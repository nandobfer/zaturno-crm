import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * ZC-63: agregação única do custo de tabela e do custo efetivo (`ai_usage_logs` em células por hora), usada pelo
 * painel "Custos por agente", pela aba Consumo e pela ferramenta MCP. O efetivo de cada célula passa pelo mesmo
 * `stepEffectiveCost` portado do Opex (aqui com a PTAX de R$ 5 e chaves pago por uso).
 */

const mocks = vi.hoisted(() => ({
  /** Células (`$group` por hora, provedor, modelo…). */
  aggregate: vi.fn(),
  /** Opções do filtro de empresa (`$group` por `companyId`). */
  companyAggregate: vi.fn(),
  companies: [{ _id: 'c1', nome: 'Acme' }, { _id: 'c2', nome: 'Beta' }, { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', nome: 'Zeta' }] as Array<{ _id: string; nome: string }>,
  subscriptionTotal: 0,
  pending: [] as Array<Record<string, unknown>>,
  bulkWrite: vi.fn(async (ops: unknown[]) => ({ modifiedCount: ops.length })),
  createStepPricer: vi.fn(),
  keys: new Map<string, { keyId: string; name: string; provider: string; billing: Record<string, unknown> }>(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(async () => undefined) }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/integrations/store', () => ({ loadStoredIntegration: vi.fn(async () => ({ apiKeys: [{ id: 'key_aaaaaaaaaaaaaaaaaa' }] })) }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: (query: { _id: { $in: string[] } }) => ({ select: () => ({ lean: async () => mocks.companies.filter((row) => query._id.$in.includes(row._id)) }) }) } }))
vi.mock('@/lib/db/models/AiUsageLog', () => ({
  AiUsageLog: {
    aggregate: (pipeline: Array<{ $group?: { _id: Record<string, unknown> } }>) => ('$ifNull' in (pipeline[1]?.$group?._id ?? {}) ? mocks.companyAggregate(pipeline) : mocks.aggregate(pipeline)),
    bulkWrite: mocks.bulkWrite,
    find: () => ({ select: () => ({ limit: () => ({ lean: async () => mocks.pending.splice(0) }) }) }),
  },
}))
vi.mock('@/lib/ai/pricing/server', () => ({ createStepPricer: mocks.createStepPricer }))
vi.mock('@/features/ai-billing/server/billing-context', () => ({
  buildBillingLookup: async () => ({
    key: (id: string) => mocks.keys.get(id) ?? null,
    fx: () => 5,
    subscriptionDay: () => ({ kind: 'routine', total: mocks.subscriptionTotal }),
    creditsExhaustedAt: () => null,
  }),
}))

import { calendarDaysOf, computeAiCosts, computeProviderCosts, estimateMissingListCosts } from '@/features/ai-billing/server/usage-costs'

type CellId = { hour: Date; provider: string; model: string; apiKeyId: string | null; feature: string; companyId: string | null; priced: boolean; estimated: boolean; costless: boolean }
const cell = (id: Partial<CellId>, totals: { requests?: number; failedRequests?: number; listUsd?: number } = {}) => ({
  _id: { hour: new Date('2026-11-23T15:00:00Z'), provider: 'gemini', model: 'gemini-3-flash', apiKeyId: null, feature: 'sales-agent', companyId: 'c1', priced: true, estimated: false, costless: false, ...id },
  requests: totals.requests ?? 1,
  failedRequests: totals.failedRequests ?? 0,
  listUsd: totals.listUsd ?? 0,
  allowanceUsd: 0,
  allowanceCount: 0,
  extraUsd: 0,
  extraCount: 0,
})

const FROM = '2026-11-21T03:00:00.000Z'
const TO = '2026-11-25T02:59:59.999Z'

beforeEach(() => {
  mocks.aggregate.mockReset()
  mocks.companyAggregate.mockReset()
  mocks.companyAggregate.mockResolvedValue([])
  mocks.subscriptionTotal = 0
  mocks.bulkWrite.mockClear()
  mocks.createStepPricer.mockReset()
  mocks.pending.length = 0
  mocks.keys.clear()
})

describe('computeAiCosts', () => {
  it('agrupa os usos por agente, com médias por chamada, por dia corrido e por dia com uso', async () => {
    mocks.aggregate.mockResolvedValue([
      cell({ feature: 'sales-agent' }, { requests: 3, listUsd: 0.3 }),
      cell({ feature: 'knowledge-reading', hour: new Date('2026-11-24T15:00:00Z') }, { requests: 1, listUsd: 0.1 }),
      cell({ feature: 'assistant-title' }, { requests: 2, listUsd: 0.02 }),
      cell({ feature: 'algo-novo', companyId: null }, { requests: 1, listUsd: 0.01 }),
    ])
    const result = await computeAiCosts({ from: FROM, to: TO })
    expect(result.calendarDays).toBe(4)
    expect(result.agents.map((agent) => [agent.key, agent.requests, agent.listUsd])).toEqual([
      ['atendente', 4, 0.4],
      ['assistente', 2, 0.02],
      ['outros', 1, 0.01],
    ])
    const atendente = result.agents[0]!
    expect(atendente).toMatchObject({ effectiveUsd: 0.4, listBrl: 2, savingsUsd: 0, activeDays: 2, partial: false })
    expect(atendente.perCall.effective.usd).toBe(0.1)
    expect(atendente.perCalendarDay.effective.usd).toBe(0.1)
    expect(atendente.perActiveDay.effective.usd).toBe(0.2)
    expect(result.total.requests).toBe(7)
    expect(result.days.map((day) => day.date)).toEqual(['2026-11-23', '2026-11-24'])
    expect(result.breakdown.companies.map((row) => row.label)).toEqual(['Acme', 'Sem empresa'])
  })

  it('créditos: o efetivo segue o plano da chave e a economia aparece', async () => {
    mocks.keys.set('key_aaaaaaaaaaaaaaaaaa', { keyId: 'key_aaaaaaaaaaaaaaaaaa', name: 'Conta A', provider: 'gemini', billing: { mode: 'credits', faceValueUsd: 100, paidAmount: 25, paidCurrency: 'USD', startsAt: '2026-11-01', expiresAt: null, exhaustedAt: null } })
    mocks.aggregate.mockResolvedValue([cell({ apiKeyId: 'key_aaaaaaaaaaaaaaaaaa' }, { requests: 2, listUsd: 4 })])
    const result = await computeAiCosts({ from: FROM, to: TO })
    expect(result.total).toMatchObject({ listUsd: 4, effectiveUsd: 1, savingsUsd: 3 })
    expect(result.breakdown.plans[0]!.label).toBe('Gemini · Conta A · Créditos')
  })

  it('modelo sem preço deixa o total parcial (com o modelo), nunca zero; falha sem tokens só conta em chamadas e falhas', async () => {
    mocks.aggregate.mockResolvedValue([
      cell({}, { listUsd: 0.5 }),
      cell({ provider: 'openai', model: 'whisper-1', feature: 'transcription', priced: false }, { requests: 2 }),
      cell({ costless: true, priced: false }, { requests: 3, failedRequests: 3 }),
    ])
    const result = await computeAiCosts({ from: FROM, to: TO })
    expect(result.total).toMatchObject({ requests: 6, failedRequests: 3, listUsd: 0.5, partial: true, missingPrices: ['openai/whisper-1'] })
    const transcricao = result.agents.find((agent) => agent.key === 'transcricao')!
    expect(transcricao).toMatchObject({ listUsd: null, effectiveUsd: null, partial: true })
    const atendente = result.agents.find((agent) => agent.key === 'atendente')!
    expect(atendente).toMatchObject({ requests: 4, failedRequests: 3, listUsd: 0.5, partial: false })
  })

  it('filtra pelo agente e pela chave da aba Consumo no $match', async () => {
    mocks.aggregate.mockResolvedValue([])
    await computeAiCosts({ from: FROM, agent: 'assistente' })
    const match = mocks.aggregate.mock.calls[0]![0][0].$match
    expect(match.feature).toEqual({ $in: ['assistant', 'assistant-title'] })
    expect(match.createdAt.$gte).toEqual(new Date(FROM))
    mocks.aggregate.mockClear()
    await computeProviderCosts({ provider: 'openai', key: 'removed' })
    expect(mocks.aggregate.mock.calls[0]![0][0].$match).toMatchObject({ provider: 'openai', apiKeyId: { $nin: [null, 'key_aaaaaaaaaaaaaaaaaa'] } })
  })
})

describe('filtro por empresa', () => {
  const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'

  it('id filtra as células pela empresa (ObjectId) e o total leva o nome dela', async () => {
    mocks.aggregate.mockResolvedValue([cell({ companyId: COMPANY }, { listUsd: 0.2 })])
    mocks.companyAggregate.mockResolvedValue([{ _id: COMPANY }, { _id: 'c1' }])
    const result = await computeAiCosts({ from: FROM, agent: 'atendente', company: COMPANY })
    const match = mocks.aggregate.mock.calls[0]![0][0].$match
    expect(String(match.companyId)).toBe(COMPANY)
    expect(match.companyId.constructor.name).toBe('ObjectId')
    expect(result.total.label).toBe('Agente Atendente · Zeta')
    expect(result.total.listUsd).toBe(0.2)
  })

  it('none traz só as chamadas sem empresa', async () => {
    mocks.aggregate.mockResolvedValue([])
    const result = await computeAiCosts({ from: FROM, company: 'none' })
    expect(mocks.aggregate.mock.calls[0]![0][0].$match.companyId).toBeNull()
    expect(result.companyOptions).toEqual([{ value: 'none', label: 'Sem empresa' }])
    expect(result.total.label).toBe('Todos os agentes · Sem empresa')
  })

  it('opções: ignoram o próprio filtro de empresa, respeitam o período e o agente, em ordem alfabética e com "Sem empresa" por último', async () => {
    mocks.aggregate.mockResolvedValue([])
    mocks.companyAggregate.mockResolvedValue([{ _id: 'c2' }, { _id: null }, { _id: 'c1' }, { _id: 'removida' }])
    const result = await computeAiCosts({ from: FROM, agent: 'assistente', company: 'c1'.padEnd(24, '0') })
    const optionsMatch = mocks.companyAggregate.mock.calls[0]![0][0].$match
    expect(optionsMatch).not.toHaveProperty('companyId')
    expect(optionsMatch.feature).toEqual({ $in: ['assistant', 'assistant-title'] })
    expect(optionsMatch.createdAt.$gte).toEqual(new Date(FROM))
    // A empresa filtrada entra mesmo sem uso no período (e sem cadastro, como "Empresa removida").
    expect(result.companyOptions).toEqual([
      { value: 'c1', label: 'Acme' },
      { value: 'c2', label: 'Beta' },
      { value: 'removida', label: 'Empresa removida' },
      { value: 'c1'.padEnd(24, '0'), label: 'Empresa removida' },
      { value: 'none', label: 'Sem empresa' },
    ])
  })

  it('assinatura dividida entre empresas: o efetivo filtrado é a parte da empresa no total do dia da chave, não o dia inteiro', async () => {
    // US$ 30/mês, renovação dia 20 → ciclo de 30 dias = US$ 1 por dia. O total do dia da chave (todas as empresas) é
    // US$ 0,40; a empresa filtrada usou US$ 0,30 → efetivo US$ 0,75 (e não US$ 1, que seria o recorte como denominador).
    mocks.keys.set('key_sub', { keyId: 'key_sub', name: 'Assinatura', provider: 'openai', billing: { mode: 'subscription', amount: 30, currency: 'USD', renewalDay: 20, iofPercent: null } })
    mocks.subscriptionTotal = 0.4
    mocks.aggregate.mockResolvedValue([cell({ provider: 'openai', model: 'gpt-5', apiKeyId: 'key_sub', companyId: COMPANY }, { listUsd: 0.3 })])
    const result = await computeAiCosts({ from: FROM, to: TO, company: COMPANY })
    expect(result.total.listUsd).toBe(0.3)
    expect(result.total.effectiveUsd).toBeCloseTo(0.75, 6)
  })
})

describe('computeProviderCosts', () => {
  it('total, por uso e por empresa (inclusive sem empresa) da mesma agregação', async () => {
    mocks.aggregate.mockResolvedValue([cell({ feature: 'summary' }, { listUsd: 1 }), cell({ feature: 'summary', companyId: null }, { listUsd: 2 })])
    const costs = await computeProviderCosts({ provider: 'gemini' })
    expect(costs.total).toMatchObject({ listUsd: 3, effectiveUsd: 3, listBrl: 15 })
    expect(costs.features.get('summary')).toMatchObject({ listUsd: 3 })
    expect(costs.companies.get('c1')).toMatchObject({ listUsd: 1 })
    expect(costs.companies.get(null)).toMatchObject({ listUsd: 2 })
  })
})

describe('estimativa do histórico (sem listCost)', () => {
  const row = (patch: Record<string, unknown>) => ({ _id: `id-${Math.random()}`, provider: 'gemini', model: 'gemini-3-flash', ok: true, inputTokens: 1000, outputTokens: 100, createdAt: new Date('2026-11-01T12:00:00Z'), ...patch })

  it('grava uma vez: estimado pelo preço atual; Go exato pela resposta; falha sem tokens sem custo; transcrição dedicada sem preço', async () => {
    mocks.createStepPricer.mockImplementation(async ({ provider }: { provider: string }) => ({
      price: (_tokens: unknown, _at: Date, billing?: { listCostUsd: number } | null) =>
        provider === 'opencode-go' ? { usd: billing?.listCostUsd ?? null, source: 'opencode-go-response', price: null, estimated: false, missingReason: null } : { usd: 0.01, source: 'models.dev', price: null, estimated: false, missingReason: null },
    }))
    mocks.pending.push(
      row({}),
      row({ provider: 'opencode-go', model: 'kimi', billing: { source: 'go', allowanceUsd: 0.001, listCostUsd: 0.002 } }),
      row({ ok: false, inputTokens: null, outputTokens: null }),
      row({ provider: 'openai', model: 'whisper-1', inputTokens: null, outputTokens: null }),
    )
    expect(await estimateMissingListCosts({})).toBe(4)
    const sets = mocks.bulkWrite.mock.calls[0]![0].map((op: { updateOne: { filter: Record<string, unknown>; update: { $set: { listCost: unknown } } } }) => {
      expect(op.updateOne.filter.listCost).toEqual({ $exists: false })
      return op.updateOne.update.$set.listCost
    })
    // Agrupado por provedor/modelo (um preço por modelo): Gemini (ok e falha), Go, Whisper.
    expect(sets).toEqual([
      expect.objectContaining({ usd: 0.01, estimated: true }),
      null,
      expect.objectContaining({ usd: 0.002, source: 'opencode-go-response', estimated: false }),
      expect.objectContaining({ usd: null, missingReason: 'Sem tabela de preço de transcrição para este modelo' }),
    ])
    // Já gravado: a próxima leitura não regrava.
    mocks.bulkWrite.mockClear()
    expect(await estimateMissingListCosts({})).toBe(0)
    expect(mocks.bulkWrite).not.toHaveBeenCalled()
  })
})

describe('estimativa do histórico do Vercel AI Gateway', () => {
  it('custo já informado (costUsd > 0) vira custo de tabela exato; 0 (BYOK) ou nulo vai pelo catálogo, estimado', async () => {
    const priceCalls: Array<number | null | undefined> = []
    mocks.createStepPricer.mockImplementation(async () => ({
      price: (_tokens: unknown, _at: Date, _billing: unknown, reportedUsd?: number | null) => {
        priceCalls.push(reportedUsd)
        return typeof reportedUsd === 'number' && reportedUsd > 0
          ? { usd: reportedUsd, source: 'vercel-gateway-reported', price: null, estimated: false, missingReason: null }
          : { usd: 0.05, source: 'vercel-gateway-catalog', price: null, estimated: false, missingReason: null }
      },
    }))
    const base = { provider: 'vercel-gateway', model: 'openai/gpt-5', ok: true, inputTokens: 1000, outputTokens: 100, createdAt: new Date('2026-11-01T12:00:00Z') }
    mocks.pending.push({ ...base, _id: 'g1', costUsd: 0.0321 }, { ...base, _id: 'g2', costUsd: 0 }, { ...base, _id: 'g3', costUsd: null })
    await estimateMissingListCosts({})
    expect(priceCalls).toEqual([0.0321, 0, null])
    const sets = mocks.bulkWrite.mock.calls[0]![0].map((op: { updateOne: { update: { $set: { listCost: unknown } } } }) => op.updateOne.update.$set.listCost)
    expect(sets).toEqual([
      expect.objectContaining({ usd: 0.0321, source: 'vercel-gateway-reported', estimated: false }),
      expect.objectContaining({ usd: 0.05, source: 'vercel-gateway-catalog', estimated: true }),
      expect.objectContaining({ usd: 0.05, source: 'vercel-gateway-catalog', estimated: true }),
    ])
  })
})

describe('calendarDaysOf', () => {
  it('conta os dias corridos de Brasília do período, sem passar de hoje', () => {
    expect(calendarDaysOf({ from: FROM, to: TO }, [], new Date('2026-12-01T00:00:00Z'))).toBe(4)
    expect(calendarDaysOf({ from: FROM, to: '2026-12-31T00:00:00Z' }, [], new Date('2026-11-22T12:00:00Z'))).toBe(2)
    expect(calendarDaysOf({}, [], new Date())).toBe(0)
  })
})
