import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PricingReport } from '@/features/whatsapp/meta/pricing-analytics'

const COMPANY = '6b01a5bb42b68c2b1c6ae9e1'
const NUMBER = '6b01bac7f38237c51e839560'

const mocks = vi.hoisted(() => ({
  numbers: [] as Array<Record<string, unknown>>,
  report: null as unknown as PricingReport,
  buckets: [] as unknown[],
  first: null as null | { enviadaEm: Date },
  exists: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({
  WhatsAppNumber: {
    find: () => ({ sort: () => ({ lean: async () => mocks.numbers }) }),
    exists: (...args: unknown[]) => mocks.exists(...args),
  },
}))
vi.mock('@/lib/db/models/WhatsAppSentMessage', () => ({
  WhatsAppSentMessage: {
    findOne: () => ({ sort: () => ({ select: () => ({ lean: async () => mocks.first }) }) }),
    aggregate: async () => mocks.buckets,
    countDocuments: async () => 0,
  },
}))
vi.mock('@/features/whatsapp/numbers/credentials', () => ({
  credentialsOf: (doc: Record<string, unknown>) => ({ id: String(doc._id), companyId: COMPANY, wabaId: 'W', phoneNumberId: 'P', accessToken: 't', displayPhoneNumber: '+55 41 8829-4920' }),
}))
vi.mock('@/features/whatsapp/costs/meta-real-cost', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/whatsapp/costs/meta-real-cost')>()),
  numberCostReport: async () => mocks.report,
  isSharedNumber: async () => false,
}))
vi.mock('@/features/whatsapp/costs/pricing-service', () => ({ loadPricingEntries: async () => [] }))
vi.mock('@/features/whatsapp/costs/spend-status', () => ({ getSpendOverview: async () => ({}) }))

import { getWhatsAppRealCost } from '@/features/whatsapp/costs/cost-service'
import type { CompanyContext } from '@/lib/auth/context'

const ctx = { companyId: COMPANY, can: () => true } as unknown as CompanyContext
const NOW = new Date('2026-11-27T02:00:00.000Z')

beforeEach(() => {
  mocks.numbers = [{ _id: NUMBER }]
  mocks.first = { enviadaEm: new Date('2026-11-25T17:35:31.338Z') }
  mocks.exists.mockResolvedValue(true)
  // pricing_analytics real (26/11/2026): 2 Utilidade em 23/11 e 3 Marketing da campanha em 25/11, antes do registro.
  mocks.report = {
    currency: 'BRL',
    warnings: [],
    points: [
      { start: '2026-11-23T03:00:00.000Z', end: '2026-11-24T03:00:00.000Z', phoneNumber: null, pricingCategory: 'UTILITY', volume: 2, cost: 0.07 },
      { start: '2026-11-25T03:00:00.000Z', end: '2026-11-26T03:00:00.000Z', phoneNumber: null, pricingCategory: 'MARKETING', volume: 3, cost: 0.9651 },
      { start: '2026-11-26T03:00:00.000Z', end: '2026-11-27T03:00:00.000Z', phoneNumber: null, pricingCategory: 'SERVICE', volume: 4, cost: 0 },
    ],
  }
  mocks.buckets = [{ _id: { em: new Date('2026-11-26T15:00:00.000Z'), categoria: 'SERVICE', cobravel: false }, total: 4 }]
})

describe('custo real na Meta conciliado com o registro (ZC-62)', () => {
  it('devolve o real e a parte cobrada fora do registro, por categoria, com o início do registro', async () => {
    const result = await getWhatsAppRealCost(ctx, {}, NOW)
    expect(result).toMatchObject({ disponivel: true, custo: 1.04 })
    expect(result.conciliacao).toEqual({
      foraDoRegistro: { mensagens: 5, custo: 1.0351 },
      naoCobradas: { mensagens: 0 },
      porCategoria: [
        { chave: 'MARKETING', rotulo: 'Marketing', mensagens: 3, custo: 0.9651 },
        { chave: 'UTILITY', rotulo: 'Utilidade', mensagens: 2, custo: 0.07 },
        { chave: 'SERVICE', rotulo: expect.any(String), mensagens: 4, custo: 0 },
      ],
      registroDesde: '2026-11-25T17:35:31.338Z',
    })
  })

  it('sem custo real (crédito de parceiro) não há conciliação', async () => {
    mocks.report = { currency: null, warnings: ['A Meta não informa o custo desta conta (crédito de parceiro).'], points: [{ start: '2026-11-25T03:00:00.000Z', phoneNumber: null, pricingCategory: 'MARKETING', volume: 3, cost: null }] }
    const result = await getWhatsAppRealCost(ctx, {}, NOW)
    expect(result).toMatchObject({ disponivel: false, conciliacao: null })
  })

  it('número de outra empresa → 404', async () => {
    mocks.exists.mockResolvedValue(null)
    await expect(getWhatsAppRealCost(ctx, { numero: '6b060f66b8a81a2999a58e44' }, NOW)).rejects.toMatchObject({ status: 404 })
  })
})
