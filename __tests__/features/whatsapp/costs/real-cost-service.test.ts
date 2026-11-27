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
  shared: false,
  pipelines: [] as unknown[],
  counts: { own: 0, all: 0 },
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
    aggregate: async (pipeline: unknown[]) => {
      mocks.pipelines.push(pipeline)
      return mocks.buckets
    },
    countDocuments: async (filter: Record<string, unknown>) => ('companyId' in filter ? mocks.counts.own : mocks.counts.all),
  },
}))
vi.mock('@/features/whatsapp/numbers/credentials', () => ({
  credentialsOf: (doc: Record<string, unknown>) => ({ id: String(doc._id), companyId: COMPANY, wabaId: 'W', phoneNumberId: 'P', accessToken: 't', displayPhoneNumber: '+55 41 8829-4920' }),
}))
vi.mock('@/features/whatsapp/costs/meta-real-cost', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/whatsapp/costs/meta-real-cost')>()),
  numberCostReport: async () => mocks.report,
  isSharedNumber: async () => mocks.shared,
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
  // Grupos crus do registro (como sai do `$group`): 4 textos livres com cobrança gratuita informada em 26/11.
  mocks.buckets = [{ _id: { em: new Date('2026-11-26T15:00:00.000Z'), template: false, templateCategoria: null, registrada: true, categoria: 'SERVICE', cobravel: false }, total: 4 }]
  mocks.shared = false
  mocks.pipelines = []
  mocks.counts = { own: 0, all: 0 }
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

  it('o registro entra pela mesma seleção do estimado e pela categoria efetiva: template sem cobrança casa com a categoria do template', async () => {
    mocks.buckets = [
      { _id: { em: new Date('2026-11-25T12:00:00.000Z'), template: true, templateCategoria: 'marketing', registrada: false, categoria: null, cobravel: null }, total: 2 },
      { _id: { em: new Date('2026-11-23T12:00:00.000Z'), template: true, templateCategoria: null, registrada: false, categoria: null, cobravel: null }, total: 2 },
    ]
    const result = await getWhatsAppRealCost(ctx, {}, NOW)
    // 2 das 3 Marketing estão no registro; o template sem categoria não casa com as 2 Utilidade.
    expect(result.conciliacao?.foraDoRegistro).toEqual({ mensagens: 3, custo: 0.3917 })
    const match = (mocks.pipelines[0] as Array<{ $match?: Record<string, unknown> }>)[0]!.$match!
    expect(match).toMatchObject({ phoneNumberId: 'P', status: { $ne: 'falha' }, reacao: { $ne: true }, $or: [{ cobranca: { $ne: null } }, { status: { $in: ['entregue', 'lida'] } }] })
  })

  it('número compartilhado: custo e contagens da conciliação com o mesmo rateio', async () => {
    mocks.shared = true
    mocks.counts = { own: 3, all: 10 } // a empresa tem 30% das cobráveis do número
    const result = await getWhatsAppRealCost(ctx, {}, NOW)
    expect(result).toMatchObject({ disponivel: true, compartilhado: true, custo: 0.31 })
    expect(result.conciliacao?.foraDoRegistro).toEqual({ mensagens: 2, custo: 0.3105 })
    expect(result.conciliacao?.porCategoria).toEqual([
      { chave: 'MARKETING', rotulo: 'Marketing', mensagens: 1, custo: 0.2895 },
      { chave: 'UTILITY', rotulo: 'Utilidade', mensagens: 1, custo: 0.021 },
      { chave: 'SERVICE', rotulo: expect.any(String), mensagens: 1, custo: 0 },
    ])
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
