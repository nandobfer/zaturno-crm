import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clients: [] as Array<Record<string, unknown>>,
  offer: null as null | { itens: Array<{ productId: string }> },
  activeProducts: [] as Array<{ _id: string }>,
  availability: vi.fn(),
  totals: vi.fn(),
  classificador: vi.fn(),
  bought: vi.fn(),
  between: vi.fn(),
  clientFilter: null as Record<string, unknown> | null,
}))
const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    find: (filter: Record<string, unknown>) => {
      mocks.clientFilter = filter
      return chain(() => mocks.clients)
    },
  },
}))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: () => chain(() => mocks.clients.map((client) => ({ _id: `c-${client._id}`, clientId: client._id, whatsappValido: true }))) } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { findOne: () => chain(() => null) } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { findOne: () => chain(() => mocks.offer) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(() => mocks.activeProducts) } }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => new Map() }))
vi.mock('@/features/clients/services/purchase-status-service', () => ({ getPurchaseRules: async () => ({}), clientPurchaseStatus: () => ({ status: 'ativo' }) }))
vi.mock('@/features/purchase-history/services/purchase-history-service', () => ({ purchaseHistoryAvailability: mocks.availability, purchaseTotals: mocks.totals, clientsWhoPurchasedBetween: mocks.between }))
vi.mock('@/features/classificador/services/audience-classificador', () => ({ loadClassificadorAudience: mocks.classificador, clientsWhoBought: mocks.bought }))

import { campaignProductIds, computeAudience } from '@/features/campaigns/services/audience-service'
import { companyCtx, IDS } from '../../helpers/auth'

const P1 = '64b00000000000000000e001'
const P2 = '64b00000000000000000e002'
const CONTEXT = { source: { id: 'f1', nome: 'API de entrada', conector: 'api' } }
const segment = (compraProdutos: unknown[], filiais: string[] | 'todas' = 'todas') => ({ filiais, filtros: { compraProdutos } }) as never

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clients = [
    { _id: 'a', filialId: IDS.branch1, cidade: 'Cascavel', uf: 'PR' },
    { _id: 'b', filialId: IDS.branch1, cidade: 'Cascavel', uf: 'PR' },
  ]
  mocks.offer = { itens: [{ productId: P1 }, { productId: P2 }] }
  mocks.activeProducts = [{ _id: P1 }]
  mocks.availability.mockResolvedValue({ disponivel: true, context: CONTEXT })
  mocks.totals.mockResolvedValue({ porCliente: new Map([['a', new Map([[P1, 3]])]]) })
  mocks.classificador.mockResolvedValue(null)
  mocks.bought.mockResolvedValue(new Set(['b']))
  mocks.between.mockResolvedValue(new Set(['b']))
})

describe('público com o filtro "Compra de produtos" (issue #125)', () => {
  it('o atalho "Produtos da campanha" usa os itens da oferta atual; uma leitura por período, nas filiais do segmento', async () => {
    const result = await computeAudience(companyCtx(['admin']), segment([{ tipo: 'comprou', produtos: { atalho: 'campanha' }, periodoMeses: 6 }], [IDS.branch1]), { modo: 'oferta', offerId: '64b0000000000000000000d1', productIds: [] })
    expect(mocks.totals).toHaveBeenCalledTimes(1)
    expect(mocks.totals).toHaveBeenCalledWith(expect.objectContaining({ productIds: [P1, P2], filialIds: [IDS.branch1], meses: 6 }))
    expect(result.incluidos.map((client) => client.id)).toEqual(['a'])
    expect(result.exclusoes.foraFiltros).toBe(1)
    expect(result.regrasCompraIgnoradas).toBe(false)
  })

  it('"Não comprou" inclui quem não tem histórico', async () => {
    const result = await computeAudience(companyCtx(['admin']), segment([{ tipo: 'nao_comprou', produtos: { productIds: [P1] }, periodoMeses: 12 }]))
    expect(result.incluidos.map((client) => client.id)).toEqual(['b'])
  })

  it('sem histórico de compras ("Não usar" ou sem carga): as regras s\u00e3o ignoradas e o resumo avisa', async () => {
    mocks.availability.mockResolvedValue({ disponivel: false, motivo: 'Configure o histórico de compras em Fontes de dados.' })
    const result = await computeAudience(companyCtx(['admin']), segment([{ tipo: 'comprou', produtos: { productIds: [P1] }, periodoMeses: 12 }]))
    expect(mocks.totals).not.toHaveBeenCalled()
    expect(result.clientes).toBe(2)
    expect(result.regrasCompraIgnoradas).toBe(true)
  })

  it('escopo de filial vazio: as compras s\u00e3o lidas de nenhuma filial, nunca de todas', async () => {
    const ctx = companyCtx(['vendedor'], [])
    await computeAudience(ctx, segment([{ tipo: 'comprou', produtos: { productIds: [P1] }, periodoMeses: 3 }]))
    for (const [call] of mocks.totals.mock.calls as unknown as Array<[{ filialIds: unknown }]>) expect(call.filialIds).toEqual([])
  })

  it('produtos da campanha: avulsos s\u00f3 os ativos; oferta = os itens; sem oferta = nenhum', async () => {
    const ctx = companyCtx(['admin'])
    expect(await campaignProductIds(ctx, { modo: 'produtos', offerId: null, productIds: [P1, P2] })).toEqual([P1])
    expect(await campaignProductIds(ctx, { modo: 'oferta', offerId: '64b0000000000000000000d1', productIds: [] })).toEqual([P1, P2])
    expect(await campaignProductIds(ctx, { modo: 'nenhuma', offerId: null, productIds: [] })).toEqual([])
    expect(await campaignProductIds(ctx, null)).toEqual([])
  })

  it('"Compra de produtos" e "Comprou o produto" (Classificador) gravados juntos: os dois valem (E)', async () => {
    mocks.totals.mockResolvedValue({ porCliente: new Map([['b', new Map([[P1, 2]])]]) })
    mocks.bought.mockResolvedValue(new Set(['a', 'b']))
    const both = { filiais: 'todas', filtros: { compraProdutos: [{ tipo: 'comprou', produtos: { productIds: [P1] }, periodoMeses: 12 }], produtosComprados: { productIds: [P2], meses: 6 } } } as never
    const result = await computeAudience(companyCtx(['admin']), both)
    expect(mocks.bought).toHaveBeenCalledTimes(1)
    expect(result.incluidos.map((client) => client.id)).toEqual(['b'])
    expect(result.classificador).toBeNull()
  })


})

describe('público com os filtros do #197', () => {
  it('regra por categoria: os produtos da categoria são lidos do cadastro e a mínima vale para a soma', async () => {
    mocks.activeProducts = [{ _id: P1, categoria: 'Pneus de carga' }, { _id: P2, categoria: 'Pneus de carga' }] as never
    mocks.totals.mockResolvedValue({ porCliente: new Map([['a', new Map([[P1, 6], [P2, 4]])], ['b', new Map([[P1, 9]])]]) })
    const result = await computeAudience(companyCtx(['admin']), segment([{ tipo: 'comprou', produtos: { categorias: ['Pneus de carga'] }, periodoMeses: 6, quantidadeMinima: 10 }]))
    expect(mocks.totals).toHaveBeenCalledWith(expect.objectContaining({ productIds: [P1, P2], meses: 6 }))
    expect(result.incluidos.map((client) => client.id)).toEqual(['a'])
  })

  it('"Comprou entre" lê o histórico pelos meses inteiros, nas filiais do segmento', async () => {
    const result = await computeAudience(companyCtx(['admin']), { filiais: [IDS.branch1], filtros: { periodoCompra: { modo: 'comprou_entre', de: '2025-10-15', ate: '2025-11-02' } } } as never)
    expect(mocks.between).toHaveBeenCalledWith(expect.objectContaining({ de: '2025-10', ate: '2025-11', filialIds: [IDS.branch1] }))
    expect(result.incluidos.map((client) => client.id)).toEqual(['b'])
  })

  it('"Comprou entre" sem histórico: ignorado com aviso (não esvazia o público)', async () => {
    mocks.availability.mockResolvedValue({ disponivel: false, configurada: false, motivo: 'Configure o histórico de compras em Fontes de dados.' })
    const result = await computeAudience(companyCtx(['admin']), { filiais: 'todas', filtros: { periodoCompra: { modo: 'comprou_entre', de: '2025-10-01', ate: '2025-10-31' } } } as never)
    expect(mocks.between).not.toHaveBeenCalled()
    expect(result.periodoCompraIgnorado).toBe(true)
    expect(result.clientes).toBe(2)
  })

  it('carteira restrita (Vendedor): a base do público é só a carteira dele (D3); sem restrição, a filial inteira', async () => {
    const seller = await computeAudience(companyCtx(['vendedor']), { filiais: 'todas', filtros: {} } as never)
    expect(seller.carteiraRestrita).toBe(true)
    expect(mocks.clientFilter).toHaveProperty('vendedorId')
    const admin = await computeAudience(companyCtx(['admin']), { filiais: 'todas', filtros: {} } as never)
    expect(admin.carteiraRestrita).toBe(false)
    expect(mocks.clientFilter).not.toHaveProperty('vendedorId')
  })

  it('escopo gravado (aprovação): vale o de quem submeteu, mesmo com quem consulta sem restrição', async () => {
    const vendedor = '64b0000000000000000000e1'
    const result = await computeAudience(companyCtx(['admin']), { filiais: 'todas', filtros: {} } as never, null, { filiais: null, vendedores: [vendedor, null] })
    expect(result.carteiraRestrita).toBe(true)
    expect((mocks.clientFilter as { vendedorId: { $in: unknown[] } }).vendedorId.$in.map((id) => (id === null ? null : String(id)))).toEqual([vendedor, null])
  })
})
