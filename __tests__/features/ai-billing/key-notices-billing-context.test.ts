import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * ZC-63: avisos do plano da chave (`keyBillingNotices`: ciclo, rateio, ociosidade, créditos, mesma assinatura com
 * valores diferentes) e contexto do custo efetivo (`buildBillingLookup`: PTAX, total diário da API de cota, soma do
 * CRM sem API, esgotamento dos créditos) com o Mongo simulado.
 */

const mocks = vi.hoisted(() => ({
  subscriptionDays: [] as Array<{ provider: string; keyIds: string[]; date: string; total: number }>,
  subscriptionQueries: [] as unknown[],
  /** `ai_usage_logs`: dias com uso (avisos), soma por chave/dia (sem API) e custo por hora (créditos). */
  usageDays: [] as Array<{ _id: string }>,
  plainTotals: [] as Array<{ _id: { key: string; date: string }; total: number }>,
  creditHours: [] as Array<{ _id: Date; total: number }>,
  aggregates: [] as unknown[][],
  stored: new Map<string, { apiKeys: Array<{ id: string; name: string; billing?: unknown }> }>(),
  fx: { rates: new Map<string, number>(), missing: [] as string[] },
  backfill: vi.fn(),
  refresh: vi.fn(async () => 'ok'),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(async () => undefined) }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/integrations/store', () => ({ loadStoredIntegration: async (id: string) => mocks.stored.get(id) ?? null }))
vi.mock('@/lib/db/models/AiSubscriptionDay', () => ({
  AiSubscriptionDay: {
    find: (query: { provider?: string; keyIds: string | { $in: string[] }; date: { $in: string[] } }) => {
      mocks.subscriptionQueries.push(query)
      const ids = typeof query.keyIds === 'string' ? [query.keyIds] : query.keyIds.$in
      return { lean: async () => mocks.subscriptionDays.filter((doc) => (!query.provider || doc.provider === query.provider) && doc.keyIds.some((id) => ids.includes(id)) && query.date.$in.includes(doc.date)) }
    },
  },
}))
vi.mock('@/lib/db/models/AiUsageLog', () => ({
  AiUsageLog: {
    aggregate: async (pipeline: Array<Record<string, { _id?: unknown }>>) => {
      mocks.aggregates.push(pipeline)
      const id = JSON.stringify(pipeline[1]!.$group!._id)
      if (id.includes('$dateTrunc')) return mocks.creditHours
      if (id.includes('"key"')) return mocks.plainTotals
      return mocks.usageDays
    },
  },
}))
vi.mock('@/features/ai-billing/server/fx', () => ({ loadFxRates: async () => mocks.fx, requestFxBackfill: mocks.backfill }))
// ZC-75: a leitura das assinaturas é a rotina do módulo /ia da biblioteca.
vi.mock('@/lib/ai/runtime', () => ({ iaReady: async () => undefined }))
vi.mock('@nandobfer/integracoes/modules/integrations/ia/features/ai-billing/server/subscription-days', () => ({ runSubscriptionDaysRoutine: mocks.refresh }))

import { keyBillingNotices } from '@/features/ai-billing/server/key-notices'
import { buildBillingLookup, resetBillingContextForTests } from '@/features/ai-billing/server/billing-context'
import type { StoredApiKey } from '@/lib/integrations/store'

// 26/11/2026 12:00 UTC; renovação no dia 20 → ciclo 20/11–20/12 (30 dias). Mensalidade US$ 30 = US$ 1 por dia.
const NOW = new Date('2026-11-26T12:00:00Z')
const SUB = { mode: 'subscription', amount: 30, currency: 'USD', renewalDay: 20, iofPercent: null }
/** O `Intl` separa "US$" do valor com espaço rígido. */
const plain = (list: string[] | undefined) => list?.map((text) => text.replace(/\u00a0/g, ' '))
const item = (id: string, billing: unknown, name = id) => ({ id, name, billing, secret: null, createdAt: NOW, updatedAt: NOW }) as unknown as StoredApiKey

beforeEach(() => {
  mocks.subscriptionDays = []
  mocks.subscriptionQueries = []
  mocks.usageDays = []
  mocks.plainTotals = []
  mocks.creditHours = []
  mocks.aggregates = []
  mocks.stored.clear()
  mocks.fx = { rates: new Map(), missing: [] }
  mocks.backfill.mockClear()
  mocks.refresh.mockClear()
  resetBillingContextForTests()
})

describe('keyBillingNotices — assinatura', () => {
  it('com API de cota: dias com total 0 são ociosidade e hoje não conta; a cota dos dias com uso aparece como rateada', async () => {
    const day = (date: string, total: number) => ({ provider: 'opencode-go', keyIds: ['go1'], date, total })
    mocks.subscriptionDays = [day('2026-11-20', 0), day('2026-11-21', 2.5), day('2026-11-22', 0), day('2026-11-24', 1), day('2026-11-25', 0), day('2026-11-26', 0)]
    const notices = await keyBillingNotices('opencode-go', [item('go1', SUB)], NOW)
    // 20/11–26/11 = 7 dias; hoje (26) fora; sem uso: 20, 22 e 25 → 3 dias; fechados com uso: 6 − 3 = 3.
    expect(plain(notices.get('go1'))).toEqual(['Ciclo atual (desde 20/11): US$ 3,00 rateado(s) em 3 dia(s) com uso; 3 dia(s) sem uso, ociosidade de US$ 3,00 (não atribuída a nenhum agente).'])
  })

  it('com API de cota: chave da mesma assinatura com plano diferente ou sem plano de assinatura gera aviso', async () => {
    mocks.subscriptionDays = [{ provider: 'opencode-go', keyIds: ['go1', 'go2', 'go3'], date: '2026-11-25', total: 1 }]
    const notices = await keyBillingNotices('opencode-go', [item('go1', SUB, 'Conta 1'), item('go2', { ...SUB, amount: 10 }, 'Conta 2'), item('go3', undefined, 'Conta 3')], NOW)
    expect(notices.get('go1')).toEqual(expect.arrayContaining(['A chave Conta 2 é da mesma assinatura com valores diferentes: confira o plano das duas.', 'A chave Conta 3 é da mesma assinatura e está sem plano de assinatura.']))
    expect(notices.has('go3')).toBe(false)
  })

  it('sem API de cota: dias sem nenhuma chamada da chave no ciclo são ociosidade (hoje não conta)', async () => {
    mocks.usageDays = [{ _id: '2026-11-21' }, { _id: '2026-11-24' }, { _id: '2026-11-26' }]
    const notices = await keyBillingNotices('openai', [item('oa1', SUB)], NOW)
    expect(plain(notices.get('oa1'))).toEqual(['Ciclo atual (desde 20/11): US$ 2,00 rateado(s) em 2 dia(s) com uso; 4 dia(s) sem uso, ociosidade de US$ 4,00 (não atribuída a nenhum agente).'])
    const match = (mocks.aggregates[0]![0] as { $match: { apiKeyId: string; createdAt: { $gte: Date } } }).$match
    expect(match).toEqual({ apiKeyId: 'oa1', createdAt: { $gte: new Date('2026-11-20T00:00:00Z') } })
  })
})

describe('keyBillingNotices — créditos', () => {
  const CREDITS = { mode: 'credits', faceValueUsd: 300, paidAmount: 0, paidCurrency: 'USD', startsAt: '2026-11-01', expiresAt: null, exhaustedAt: null }

  it('com saldo: quanto o CRM já usou e quanto resta', async () => {
    mocks.creditHours = [{ _id: new Date('2026-11-10T10:00:00Z'), total: 10 }, { _id: new Date('2026-11-20T10:00:00Z'), total: 2 }]
    const notices = await keyBillingNotices('openai', [item('c1', CREDITS)], NOW)
    expect(plain(notices.get('c1'))).toEqual(['O CRM já usou US$ 12,00 de US$ 300,00 (custo de tabela); restam US$ 288,00.'])
  })

  it('vencidos, esgotados pela soma e ainda não iniciados', async () => {
    expect((await keyBillingNotices('openai', [item('c1', { ...CREDITS, expiresAt: '2026-11-25' })], NOW)).get('c1')).toEqual(['Créditos vencidos: as chamadas usam o custo de tabela (pago por uso).'])
    mocks.creditHours = [{ _id: new Date('2026-11-10T10:00:00Z'), total: 250 }, { _id: new Date('2026-11-20T10:00:00Z'), total: 100 }]
    expect((await keyBillingNotices('openai', [item('c1', CREDITS)], NOW)).get('c1')).toEqual(['Créditos esgotados: as chamadas usam o custo de tabela (pago por uso).'])
    mocks.creditHours = []
    expect((await keyBillingNotices('openai', [item('c1', { ...CREDITS, startsAt: '2026-12-01' })], NOW)).get('c1')).toEqual(['Créditos ainda não iniciados (começam em 01/12/2026).'])
  })

  it('pago por uso não tem aviso', async () => {
    expect((await keyBillingNotices('openai', [item('u1', undefined)], NOW)).size).toBe(0)
  })
})

describe('buildBillingLookup', () => {
  const step = (patch: Record<string, unknown>) => ({ id: 's', at: new Date('2026-11-25T15:00:00Z'), provider: 'openai', model: 'gpt-5', apiKeyId: null, listUsd: 0.1, estimated: false, allowanceUsd: null, extraUsd: null, ...patch })

  it('planos das chaves, total diário da API de cota e soma do CRM por chave/dia sem API', async () => {
    mocks.stored.set('ai_opencode_go', { apiKeys: [{ id: 'go1', name: 'Go', billing: SUB }] })
    mocks.stored.set('ai_openai', { apiKeys: [{ id: 'oa1', name: 'OpenAI', billing: SUB }] })
    mocks.subscriptionDays = [{ provider: 'opencode-go', keyIds: ['go1'], date: '2026-11-25', total: 1.5 }]
    mocks.plainTotals = [{ _id: { key: 'oa1', date: '2026-11-25' }, total: 0.8 }]
    mocks.fx = { rates: new Map([['2026-11-25', 5.4]]), missing: [] }
    const lookup = await buildBillingLookup([step({ provider: 'opencode-go', model: 'kimi', apiKeyId: 'go1' }), step({ apiKeyId: 'oa1' })])
    expect(lookup.key('go1')).toMatchObject({ name: 'Go', provider: 'opencode-go', billing: SUB })
    expect(lookup.key('removida')).toBeNull()
    expect(lookup.fx('2026-11-25')).toBe(5.4)
    expect(lookup.subscriptionDay('opencode-go', 'go1', '2026-11-25')).toEqual({ kind: 'api', total: 1.5 })
    expect(lookup.subscriptionDay('openai', 'oa1', '2026-11-25')).toEqual({ kind: 'routine', total: 0.8 })
    expect(lookup.subscriptionDay('openai', 'oa1', '2026-11-24')).toEqual({ kind: 'routine', total: 0 })
    // Soma do CRM: só a chave sem API, no dia UTC das chamadas, só com custo de tabela.
    const plain = mocks.aggregates.find((pipeline) => JSON.stringify(pipeline).includes('"key"'))!
    expect((plain[0] as { $match: unknown }).$match).toEqual({ apiKeyId: { $in: ['oa1'] }, createdAt: { $gte: new Date('2026-11-25T00:00:00Z'), $lt: new Date('2026-11-26T00:00:00Z') }, 'listCost.usd': { $ne: null } })
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('dia da API de cota ainda não gravado: total desconhecido (parcial) e leitura das assinaturas em segundo plano', async () => {
    mocks.stored.set('ai_opencode_go', { apiKeys: [{ id: 'go1', name: 'Go', billing: SUB }] })
    const lookup = await buildBillingLookup([step({ provider: 'opencode-go', model: 'kimi', apiKeyId: 'go1' })])
    expect(lookup.subscriptionDay('opencode-go', 'go1', '2026-11-25')).toEqual({ kind: 'api', total: null })
    await vi.waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1))
  })

  it('PTAX faltando de um dia das chamadas pede o preenchimento em segundo plano; sem cotação, null (nunca zero)', async () => {
    mocks.fx = { rates: new Map(), missing: ['2026-11-25'] }
    const lookup = await buildBillingLookup([step({})])
    expect(mocks.backfill).toHaveBeenCalledWith(['2026-11-25'])
    expect(lookup.fx('2026-11-25')).toBeNull()
  })

  it('créditos: esgotamento automático na hora em que a soma do custo de tabela passa do valor de face', async () => {
    const credits = { mode: 'credits', faceValueUsd: 100, paidAmount: 20, paidCurrency: 'USD', startsAt: '2026-11-01', expiresAt: null, exhaustedAt: null }
    mocks.stored.set('ai_openai', { apiKeys: [{ id: 'c1', name: 'Créditos', billing: credits }] })
    mocks.creditHours = [{ _id: new Date('2026-11-10T10:00:00Z'), total: 60 }, { _id: new Date('2026-11-12T08:00:00Z'), total: 50 }, { _id: new Date('2026-11-13T09:00:00Z'), total: 5 }]
    const lookup = await buildBillingLookup([step({ apiKeyId: 'c1' })])
    // A hora que cruza (12/11 08h, soma 110) ainda é coberta; esgota a partir da seguinte.
    expect(lookup.creditsExhaustedAt('c1')).toEqual(new Date('2026-11-13T09:00:00Z'))
    const hours = mocks.aggregates.find((pipeline) => JSON.stringify(pipeline).includes('$dateTrunc'))!
    expect((hours[0] as { $match: unknown }).$match).toEqual({ apiKeyId: 'c1', createdAt: { $gte: new Date('2026-11-01T03:00:00Z') }, 'listCost.usd': { $ne: null } })
  })
})
