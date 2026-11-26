import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  source: null as null | { id: string; nome: string; conector: string },
  exists: vi.fn(),
  products: [] as Array<{ _id: string; sku: string }>,
  aggregate: vi.fn(),
}))
const chain = (value: () => unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ getEntitySource: vi.fn(async () => mocks.source) }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(() => mocks.products) } }))
vi.mock('@/lib/db/models/PurchaseHistory', () => ({ PurchaseHistory: { exists: mocks.exists, aggregate: mocks.aggregate } }))

import { lastProductPurchases, PURCHASE_HISTORY_REASONS, purchaseHistoryAvailability, purchaseTotals, type PurchaseHistoryContext } from '@/features/purchase-history/services/purchase-history-service'

const COMPANY = '64b0000000000000000000c1'
const API = { id: '64b0000000000000000000f1', nome: 'API de entrada', conector: 'api' }
const P1 = '64b00000000000000000e001'
const P2 = '64b00000000000000000e002'
const NOW = new Date('2026-10-26T12:00:00.000Z')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.source = API
  mocks.products = [
    { _id: P1, sku: '000123' },
    { _id: P2, sku: '000456' },
  ]
  mocks.aggregate.mockResolvedValue([])
})

describe('disponibilidade do histórico', () => {
  it('"Não usar" (sem fonte): indisponível com o motivo; planilha sem nada importado também', async () => {
    mocks.source = null
    expect(await purchaseHistoryAvailability(COMPANY)).toEqual({ disponivel: false, configurada: false, motivo: PURCHASE_HISTORY_REASONS.noSource })
    mocks.source = { id: '64b0000000000000000000f2', nome: 'Planilha', conector: 'planilha' }
    mocks.exists.mockResolvedValue(null)
    expect(await purchaseHistoryAvailability(COMPANY)).toEqual({ disponivel: false, configurada: true, motivo: PURCHASE_HISTORY_REASONS.empty })
  })

  it('fonte com dados: disponível, com a fonte dona no contexto', async () => {
    mocks.exists.mockResolvedValue({ _id: 'x' })
    expect(await purchaseHistoryAvailability(COMPANY)).toEqual({ disponivel: true, context: { source: API } })
  })
})

describe('purchaseTotals', () => {
  const context: PurchaseHistoryContext = { source: API as PurchaseHistoryContext['source'] }

  it('uma agregação pela fonte, janela, filiais e SKUs dos produtos', async () => {
    mocks.aggregate.mockResolvedValue([
      { _id: { clientId: 'a1', key: '000123' }, quantidade: 27 },
      { _id: { clientId: 'a2', key: '000456' }, quantidade: 1.5 },
    ])
    const totals = await purchaseTotals({ companyId: COMPANY, context, productIds: [P1, P2], filialIds: ['64b00000000000000000b001'], meses: 12, now: NOW })
    const [[pipeline]] = mocks.aggregate.mock.calls as unknown as [[Array<{ $match?: Record<string, unknown> }>]]
    expect(pipeline[0]!.$match).toMatchObject({ mes: { $gte: '2025-11' }, 'chaves.sku': { $in: ['000123', '000456'] } })
    expect(pipeline[0]!.$match).toHaveProperty('filialId')
    expect(totals.porCliente.get('a1')?.get(P1)).toBe(27)
    expect(totals.porCliente.get('a2')?.get(P2)).toBe(1.5)
  })

  it('"todas" as filiais não filtra filial; escopo vazio nunca vira global (resultado vazio, sem consulta)', async () => {
    await purchaseTotals({ companyId: COMPANY, context, productIds: [P1], filialIds: null, meses: 3, now: NOW })
    const [[pipeline]] = mocks.aggregate.mock.calls as unknown as [[Array<{ $match?: Record<string, unknown> }>]]
    expect(pipeline[0]!.$match).not.toHaveProperty('filialId')
    mocks.aggregate.mockClear()
    const empty = await purchaseTotals({ companyId: COMPANY, context, productIds: [P1], filialIds: [], meses: 12, now: NOW })
    expect(empty.porCliente.size).toBe(0)
    expect(mocks.aggregate).not.toHaveBeenCalled()
  })

  it('sem produtos (campanha sem produtos ou ids inexistentes) não consulta', async () => {
    mocks.products = []
    expect((await purchaseTotals({ companyId: COMPANY, context, productIds: [P1], filialIds: null, meses: 12, now: NOW })).porCliente.size).toBe(0)
    expect(mocks.aggregate).not.toHaveBeenCalled()
  })
})

describe('lastProductPurchases (filtro "Comprou o produto" da tela Carteiras)', () => {
  const context: PurchaseHistoryContext = { source: API as PurchaseHistoryContext['source'] }

  it('a compra mais recente por cliente entre os produtos escolhidos: ordena pelo mês e depois pela data (opcional)', async () => {
    mocks.aggregate.mockResolvedValue([
      { _id: 'a1', key: '000456', mes: '2026-10', ultimaCompraEm: new Date('2026-10-23T00:00:00Z') },
      { _id: 'a2', key: '000123', mes: '2026-08', ultimaCompraEm: null },
      { _id: 'a3', key: 'SEM-SKU', mes: '2026-09', ultimaCompraEm: null },
    ])
    const result = await lastProductPurchases({ companyId: COMPANY, context, productIds: [P1, P2], meses: 12, now: NOW })
    const [[pipeline]] = mocks.aggregate.mock.calls as unknown as [[Array<{ $match?: Record<string, unknown>; $sort?: Record<string, number>; $group?: Record<string, unknown> }>]]
    expect(pipeline[0]!.$match).toMatchObject({ mes: { $gte: '2025-11' }, 'chaves.sku': { $in: ['000123', '000456'] } })
    expect(pipeline[0]!.$match).not.toHaveProperty('filialId')
    expect(Object.keys(pipeline[1]!.$sort!)).toEqual(['mes', 'ultimaCompraEm'])
    expect(pipeline[1]!.$sort).toEqual({ mes: -1, ultimaCompraEm: -1 })
    expect(pipeline[2]!.$group).toMatchObject({ _id: '$clientId', mes: { $first: '$mes' }, ultimaCompraEm: { $first: '$ultimaCompraEm' } })
    expect([...result.entries()]).toEqual([
      ['a1', { productId: P2, mes: '2026-10', ultimaCompraEm: new Date('2026-10-23T00:00:00Z') }],
      ['a2', { productId: P1, mes: '2026-08', ultimaCompraEm: null }],
    ])
  })

  it('produto inexistente no catálogo: não consulta', async () => {
    mocks.products = []
    expect((await lastProductPurchases({ companyId: COMPANY, context, productIds: [P1], meses: 3, now: NOW })).size).toBe(0)
    expect(mocks.aggregate).not.toHaveBeenCalled()
  })
})
