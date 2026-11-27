import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const COMPANY_ID = vi.hoisted(() => 'aaaaaaaaaaaaaaaaaaaaaaaa')
const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  aggregate: vi.fn(),
  stored: vi.fn(async () => ({ apiKeys: [{ id: 'key_aaaaaaaaaaaaaaaaaa', name: 'Conta A' }, { id: 'key_bbbbbbbbbbbbbbbbbb', name: 'Conta B' }] })) as ReturnType<typeof vi.fn>,
  providerCosts: vi.fn(),
  notices: vi.fn(async () => new Map<string, string[]>()),
}))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
// Custos (ZC-63): a agregação única tem teste próprio (usage-costs); aqui só a costura com a aba Consumo.
vi.mock('@/features/ai-billing/server/usage-costs', () => ({ computeProviderCosts: mocks.providerCosts }))
vi.mock('@/features/ai-billing/server/key-notices', () => ({ keyBillingNotices: mocks.notices }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/db/models/AiUsageLog', () => ({ AiUsageLog: { aggregate: mocks.aggregate } }))
vi.mock('@/lib/integrations/store', () => ({ loadStoredIntegration: mocks.stored }))
vi.mock('@/lib/db/models/Company', () => ({
  Company: { find: () => ({ select: () => ({ lean: async () => [{ _id: COMPANY_ID, nome: 'Acme' }] }) }) },
}))

import { GET } from '@/app/api/ai/providers/[provider]/usage/route'
import { summarizeAiUsage, type AiUsageRawGroup } from '@/features/ai/server/usage'
import { aiUsageRangeQuery } from '@/features/ai/usage'
import { buildAuthContext } from '@/lib/auth/context'
import { makeRoleRow, makeUser } from '../../helpers/auth'

const caller = (permissoes: string[]) =>
  buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('custom', { _id: 'c'.repeat(24), posicao: 1, permissoes })] }))
type Pipeline = [{ $match: { provider: string; createdAt?: { $gte?: Date }; apiKeyId?: unknown } }, { $project: { costUsd: unknown } }]
const params = (provider: string) => ({ params: Promise.resolve({ provider }) })
const request = (provider: string, search = '') => new NextRequest(`http://localhost/api/ai/providers/${provider}/usage${search}`)

const group = (id: string | null, patch: Partial<AiUsageRawGroup> = {}): AiUsageRawGroup => ({
  _id: id,
  requests: 2,
  failedRequests: 0,
  inputTokens: 1000,
  outputTokens: 10,
  totalTokens: 1010,
  costUsd: 0.000042,
  missingInput: 0,
  missingOutput: 0,
  missingTokenRequests: 0,
  missingCostRequests: 0,
  ...patch,
})

const totals = (listUsd: number | null, effectiveUsd: number | null) => ({ listUsd, listBrl: listUsd === null ? null : listUsd * 5, effectiveUsd, effectiveBrl: effectiveUsd === null ? null : effectiveUsd * 5, savingsUsd: listUsd !== null && effectiveUsd !== null ? listUsd - effectiveUsd : null, savingsBrl: null, partial: false, brlPartial: false, missingPrices: [], estimated: false, notices: [] })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.providerCosts.mockResolvedValue({ total: totals(null, null), features: new Map(), companies: new Map() })
})

describe('summarizeAiUsage', () => {
  it('soma o total e ordena por chamadas, com rótulo do uso e nome da empresa', () => {
    const summary = summarizeAiUsage(
      [group('summary', { requests: 1 }), group('sales-agent', { requests: 3, failedRequests: 1 })],
      [group(COMPANY_ID, { requests: 3 }), group(null, { requests: 1 }), group('b'.repeat(24), { requests: 0 })],
      new Map([[COMPANY_ID, 'Acme']]),
    )
    expect(summary.total.requests).toBe(4)
    expect(summary.total.failedRequests).toBe(1)
    expect(summary.total.totalTokens).toBe(2020)
    expect(summary.features.map((row) => row.label)).toEqual(['Agente Atendente', 'Resumo'])
    expect(summary.companies.map((row) => row.label)).toEqual(['Acme', 'Sem empresa', 'Empresa removida'])
  })

  it('métrica que nenhum registro informou fica null (não vira zero)', () => {
    const summary = summarizeAiUsage([group('custom-x', { costUsd: 0, missingCostRequests: 2, outputTokens: 0, missingOutput: 1 })], [], new Map())
    expect(summary.total.costUsd).toBeNull()
    expect(summary.total.outputTokens).toBe(0)
    expect(summary.total.missingCostRequests).toBe(2)
    expect(summary.features[0]!.label).toBe('custom-x')
  })

  it('custo informado em parte dos registros: soma o conhecido e conta os sem custo (totais parciais)', () => {
    const summary = summarizeAiUsage([group('summary', { requests: 3, costUsd: 0.0125, missingCostRequests: 1 }), group('sales-agent', { requests: 2, costUsd: 0.5, missingCostRequests: 0 })], [], new Map())
    expect(summary.total.costUsd).toBeCloseTo(0.5125, 10)
    expect(summary.total.missingCostRequests).toBe(1)
  })
})

describe('aiUsageRangeQuery', () => {
  it('inclui o dia final inteiro', () => {
    const query = aiUsageRangeQuery('2026-10-01', '2026-10-19')!
    expect(new Date(query.from!).getHours()).toBe(0)
    expect(new Date(query.to!).getHours()).toBe(23)
  })

  it('recusa data inválida e início depois do fim', () => {
    expect(aiUsageRangeQuery('2026-02-31', '2026-03-01')).toBeNull()
    expect(aiUsageRangeQuery('2026-10-19', '2026-10-01')).toBeNull()
  })
})

describe('GET /api/ai/providers/{provider}/usage', () => {
  it('devolve o consumo do JEV com custo pela tarifa', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    mocks.aggregate.mockResolvedValue([{ features: [group('sales-agent')], companies: [group(COMPANY_ID)] }])
    const res = await GET(request('jev', '?from=2026-10-01T03:00:00.000Z&to=2026-10-20T02:59:59.999Z'), params('jev'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data.total.requests).toBe(2)
    expect(body.data.companies[0].label).toBe('Acme')
    const pipeline = mocks.aggregate.mock.calls[0]![0] as Pipeline
    expect(pipeline[0]!.$match.provider).toBe('jev')
    expect(pipeline[0]!.$match.createdAt.$gte).toBeInstanceOf(Date)
    expect(JSON.stringify(pipeline[1]!.$project.costUsd)).toContain('0.042')
  })

  it('provedor sem tarifa conhecida não estima custo', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    mocks.aggregate.mockResolvedValue([{ features: [], companies: [] }])
    const res = await GET(request('gemini'), params('gemini'))
    expect(res.status).toBe(200)
    const pipeline = mocks.aggregate.mock.calls[0]![0] as Pipeline
    expect(pipeline[1]!.$project.costUsd).toEqual({ $literal: null })
    expect((await res.json()).data.total.requests).toBe(0)
  })

  it('Vercel AI Gateway: o custo é o gravado em cada registro (informado pelo Gateway), sem tarifa no código', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    mocks.aggregate.mockResolvedValue([{ features: [group('sales-agent', { costUsd: 0.0321 })], companies: [] }])
    const res = await GET(request('vercel-gateway'), params('vercel-gateway'))
    expect(res.status).toBe(200)
    const pipeline = mocks.aggregate.mock.calls[0]![0] as Pipeline
    expect(pipeline[0]!.$match.provider).toBe('vercel-gateway')
    expect(pipeline[1]!.$project.costUsd).toEqual({ $ifNull: ['$costUsd', null] })
    expect((await res.json()).data.total.costUsd).toBe(0.0321)
  })

  it('sem integrations.ai.view responde 403', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.view']))
    const res = await GET(request('jev'), params('jev'))
    expect(res.status).toBe(403)
    expect(mocks.aggregate).not.toHaveBeenCalled()
  })

  it('filtro por chave: id recorta total e tabelas; "Todas" não filtra; sem chave e removidas', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    mocks.aggregate.mockResolvedValue([{ features: [group('summary', { requests: 1, missingTokenRequests: 1, totalTokens: 0 })], companies: [] }])
    const filtered = await GET(request('openai', '?key=key_aaaaaaaaaaaaaaaaaa'), params('openai'))
    expect(filtered.status).toBe(200)
    expect((mocks.aggregate.mock.calls[0]![0] as Pipeline)[0].$match.apiKeyId).toBe('key_aaaaaaaaaaaaaaaaaa')
    // Recortado, o aviso de totais parciais continua valendo (desconhecido não vira zero).
    expect((await filtered.json()).data.total).toMatchObject({ requests: 1, missingTokenRequests: 1, totalTokens: null })
    await GET(request('openai', '?key=all'), params('openai'))
    expect('apiKeyId' in (mocks.aggregate.mock.calls[1]![0] as Pipeline)[0].$match).toBe(false)
    await GET(request('openai', '?key=none'), params('openai'))
    expect((mocks.aggregate.mock.calls[2]![0] as Pipeline)[0].$match.apiKeyId).toBeNull()
    await GET(request('openai', '?key=removed'), params('openai'))
    expect((mocks.aggregate.mock.calls[3]![0] as Pipeline)[0].$match.apiKeyId).toEqual({ $nin: [null, 'key_aaaaaaaaaaaaaaaaaa', 'key_bbbbbbbbbbbbbbbbbb'] })
  })

  it('ZC-63: custo de tabela e efetivo no total, por uso e por empresa (mesma agregação do painel), com o resumo do plano da chave filtrada', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    mocks.aggregate.mockResolvedValue([{ features: [group('sales-agent')], companies: [group(COMPANY_ID), group(null)] }])
    mocks.providerCosts.mockResolvedValue({ total: totals(2, 0.5), features: new Map([['sales-agent', totals(2, 0.5)]]), companies: new Map([[COMPANY_ID, totals(1.5, 0.4)], [null, totals(0.5, 0.1)]]) })
    mocks.stored.mockResolvedValue({ apiKeys: [{ id: 'key_aaaaaaaaaaaaaaaaaa', name: 'Conta A', billing: { mode: 'subscription', amount: 10, currency: 'USD', renewalDay: 5, iofPercent: null } }] })
    mocks.notices.mockResolvedValue(new Map([['key_aaaaaaaaaaaaaaaaaa', ['Ciclo atual (desde 05/11): …']]]))
    const res = await GET(request('openai', '?key=key_aaaaaaaaaaaaaaaaaa'), params('openai'))
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(mocks.providerCosts).toHaveBeenCalledWith(expect.objectContaining({ provider: 'openai', key: 'key_aaaaaaaaaaaaaaaaaa' }))
    expect(data.total.cost).toMatchObject({ listUsd: 2, effectiveUsd: 0.5, savingsUsd: 1.5 })
    expect(data.features[0].cost).toMatchObject({ listUsd: 2 })
    expect(data.companies.map((row: { cost: { listUsd: number } }) => row.cost.listUsd)).toEqual([1.5, 0.5])
    expect(data.plan).toEqual({ keyName: 'Conta A', summary: expect.stringContaining('Assinatura'), notices: ['Ciclo atual (desde 05/11): …'] })
  })

  it('ZC-63: falha na agregação de custos só tira os custos da aba (nunca derruba o consumo)', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    mocks.aggregate.mockResolvedValue([{ features: [group('sales-agent')], companies: [] }])
    mocks.providerCosts.mockRejectedValue(new Error('mongo fora'))
    const res = await GET(request('gemini'), params('gemini'))
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.total.requests).toBe(2)
    expect(data.total.cost).toBeNull()
    expect(data.plan).toBeNull()
  })

  it('chave fora do padrão é recusada sem consultar (sem modo permissivo)', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    expect((await GET(request('openai', '?key=qualquer'), params('openai'))).status).toBe(400)
    expect((await GET(request('openai', '?key=key_123'), params('openai'))).status).toBe(400)
    expect(mocks.aggregate).not.toHaveBeenCalled()
  })

  it('período inválido responde 400 e provedor desconhecido 404', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    expect((await GET(request('jev', '?from=ontem'), params('jev'))).status).toBe(400)
    expect((await GET(request('jev', '?from=2026-10-19T00:00:00Z&to=2026-10-01T00:00:00Z'), params('jev'))).status).toBe(400)
    expect((await GET(request('xpto'), params('xpto'))).status).toBe(404)
  })
})
