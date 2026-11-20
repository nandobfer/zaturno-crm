import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  source: null as null | { id: string; nome: string; conector: string },
  branches: [] as Array<Record<string, unknown>>,
  products: [] as Array<Record<string, unknown>>,
  balances: [] as Array<Record<string, unknown>>,
  client: null as null | Record<string, unknown>,
  productExists: vi.fn(async () => ({ _id: 'x' }) as unknown),
  balanceFilter: vi.fn(),
  requireCompany: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(() => mocks.branches) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain(() => mocks.client) } }))
vi.mock('@/lib/db/models/Product', () => ({
  Product: { find: () => chain(() => mocks.products), distinct: vi.fn(async () => ['Pneus']), exists: mocks.productExists },
}))
vi.mock('@/lib/db/models/StockBalance', () => ({
  StockBalance: {
    find: (filter: unknown) => {
      mocks.balanceFilter(filter)
      return chain(() => mocks.balances)
    },
  },
}))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ getEntitySource: vi.fn(async () => mocks.source) }))

import { agentStockAnswers, campaignBranchStock, listStockMatrix, lookupStock } from '@/features/stock/services/stock-service'
import { GET as matrixRoute } from '@/app/api/[slug]/stock/route'
import { GET as productStockRoute } from '@/app/api/[slug]/products/[id]/stock/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const NOW = new Date('2026-10-23T12:00:00.000Z')
const PRODUCT = '64b000000000000000000001'
const CASCAVEL = '64b0000000000000000000b1'
const TOLEDO = '64b0000000000000000000b2'
const ctx = companyCtx(['admin'])
const balance = (branchId: string, disponivel: number, hoursAgo = 1, estoqueMinimo: number | null = 10) => ({
  productId: PRODUCT,
  branchId,
  disponivel,
  reservado: null,
  emTransito: null,
  previsaoChegada: null,
  estoqueMinimo,
  atualizadoEm: new Date(NOW.getTime() - hoursAgo * 3_600_000),
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.source = { id: 'f1', nome: 'Planilha', conector: 'planilha' }
  mocks.branches = [
    { _id: TOLEDO, codigo: 'TOL', nome: 'Toledo' },
    { _id: CASCAVEL, codigo: 'CVEL', nome: 'Cascavel' },
  ]
  mocks.products = [{ _id: PRODUCT, sku: '443664', nome: 'Pneu 295', categoria: 'Pneus', unidade: 'un' }]
  mocks.balances = [balance(CASCAVEL, 5)]
  mocks.client = { filialId: TOLEDO }
})

describe('leitura do estoque', () => {
  it('empresa sem fonte de estoque: nada de estoque volta (critério 1)', async () => {
    mocks.source = null
    expect(await listStockMatrix(ctx, {}, NOW)).toMatchObject({ ativo: false, items: [], filiais: [] })
    expect(await lookupStock(ctx, { busca: 'pneu' }, NOW)).toMatchObject({ ativo: false, items: [] })
    expect(await agentStockAnswers(IDS.companyA, CASCAVEL, [PRODUCT], NOW)).toBeNull()
    expect(mocks.balanceFilter).not.toHaveBeenCalled()
  })

  it('tela Estoque: uma linha por produto, filiais lado a lado e a situação; filtro por situação', async () => {
    const matrix = await listStockMatrix(ctx, {}, NOW)
    expect(matrix.filiais.map((filial) => filial.nome)).toEqual(['Cascavel', 'Toledo'])
    expect(matrix.items[0]!.saldos.map((cell) => cell.situacao)).toEqual(['baixo', 'sem_informacao'])
    expect(mocks.balanceFilter).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA }))
    expect((await listStockMatrix(ctx, { situacao: ['sem_estoque'] }, NOW)).items).toEqual([])
  })

  it('Consultar estoque: a filial do cliente vem primeiro', async () => {
    const result = await lookupStock(ctx, { busca: 'pneu', clienteId: IDS.user }, NOW)
    expect(result.clienteFilialId).toBe(TOLEDO)
    expect(result.filiais.map((filial) => filial.nome)).toEqual(['Toledo', 'Cascavel'])
  })
})

describe('estoque nas filiais da campanha (seletor de produtos, issue #153)', () => {
  const products = () => mocks.products as never

  it('todas as filiais: disponível somado, há estoque e o aviso da filial sem estoque', async () => {
    mocks.balances = [balance(CASCAVEL, 5, 1, null), balance(TOLEDO, 0)]
    const result = await campaignBranchStock(ctx, null, products(), NOW)
    expect(result.ativo).toBe(true)
    expect(result.saldos.get(PRODUCT)).toEqual({ disponivel: 5, temEstoque: true, aviso: { selo: 'sem_estoque', mensagem: 'Pneu 295 está sem estoque em 1 das filiais escolhidas.' } })
    expect(mocks.balanceFilter).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA }))
  })

  it('só as filiais do segmento que são filiais ativas da empresa contam; sem fonte, ativo false', async () => {
    mocks.balances = [balance(CASCAVEL, 5, 1, null), balance(TOLEDO, 0)]
    const outra = '64b0000000000000000000ff'
    expect((await campaignBranchStock(ctx, [CASCAVEL, outra], products(), NOW)).saldos.get(PRODUCT)).toEqual({ disponivel: 5, temEstoque: true, aviso: null })
    expect((await campaignBranchStock(ctx, [TOLEDO], products(), NOW)).saldos.get(PRODUCT)).toMatchObject({ disponivel: 0, temEstoque: false, aviso: { selo: 'sem_estoque' } })
    mocks.source = null
    expect(await campaignBranchStock(ctx, null, products(), NOW)).toEqual({ ativo: false, saldos: new Map() })
  })
})

describe('estoque para o Agente Vendedor (sem quantidade, na filial do cliente)', () => {
  it('Disponível ou Estoque baixo = disponível; zero = sem estoque', async () => {
    expect(await agentStockAnswers(IDS.companyA, CASCAVEL, [PRODUCT], NOW)).toEqual([{ id: PRODUCT, nome: 'Pneu 295', resposta: 'disponivel' }])
    mocks.balances = [balance(CASCAVEL, 0)]
    expect((await agentStockAnswers(IDS.companyA, CASCAVEL, [PRODUCT], NOW))![0]!.resposta).toBe('sem_estoque')
  })

  it('desatualizado (30 horas), sem informação ou cliente sem filial: indeterminado (critério 3)', async () => {
    mocks.balances = [balance(CASCAVEL, 50, 30)]
    expect((await agentStockAnswers(IDS.companyA, CASCAVEL, [PRODUCT], NOW))![0]!.resposta).toBe('indeterminado')
    mocks.balances = []
    expect((await agentStockAnswers(IDS.companyA, CASCAVEL, [PRODUCT], NOW))![0]!.resposta).toBe('indeterminado')
    expect((await agentStockAnswers(IDS.companyA, null, [PRODUCT], NOW))![0]!.resposta).toBe('indeterminado')
  })
})

describe('rotas do estoque', () => {
  const params = (slug = 'acme') => ({ params: Promise.resolve({ slug }) })

  it('sem "Ver estoque": 403 na tela e na ficha', async () => {
    mocks.requireCompany.mockResolvedValue({ ...companyCtx(['vendedor']), can: (key: string) => key !== 'stock.view' })
    expect((await matrixRoute(new NextRequest('http://x/api/acme/stock'), params())).status).toBe(403)
    expect((await productStockRoute(new NextRequest(`http://x/api/acme/products/${PRODUCT}/stock`), { params: Promise.resolve({ slug: 'acme', id: PRODUCT }) })).status).toBe(403)
  })

  it('slug inexistente ou sem acesso → 404 genérica; produto de outra empresa → 404', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await matrixRoute(new NextRequest('http://x/api/nao-existe/stock'), params('nao-existe'))).status).toBe(404)
    mocks.requireCompany.mockResolvedValue(ctx)
    mocks.productExists.mockResolvedValueOnce(null)
    expect((await productStockRoute(new NextRequest(`http://x/api/acme/products/${PRODUCT}/stock`), { params: Promise.resolve({ slug: 'acme', id: PRODUCT }) })).status).toBe(404)
  })

  it('com "Ver estoque": devolve a matriz com os filtros do link', async () => {
    mocks.requireCompany.mockResolvedValue(ctx)
    const res = await matrixRoute(new NextRequest(`http://x/api/acme/stock?busca=pneu&filial=${CASCAVEL}`), params())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data.filiais.map((filial: { nome: string }) => filial.nome)).toEqual(['Cascavel'])
    expect(body.data.todasFiliais).toHaveLength(2)
  })
})
