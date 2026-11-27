import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'
import { companyCtx } from '../../helpers/auth'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  find: vi.fn(),
  count: vi.fn(),
  availability: vi.fn(),
  last: vi.fn(),
  rows: [] as unknown[],
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, skip: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    find: (filter: unknown) => (mocks.find(filter), chain(() => mocks.rows)),
    countDocuments: async (filter: unknown) => (mocks.count(filter), mocks.rows.length),
    distinct: async () => [],
  },
}))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(() => [{ _id: new Types.ObjectId(PNEU), nome: 'PNEU 295/80 R22.5 X MULTI Z2' }]) } }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => new Map() }))
vi.mock('@/features/clients/services/client-search', () => ({ clientSearchFilter: async () => null }))
vi.mock('@/features/clients/services/purchase-status-service', () => ({
  getPurchaseRules: async () => ({}),
  usesRiskBand: () => false,
  purchaseStatusFilter: () => ({}),
  clientPurchaseStatus: () => ({ status: 'ativo' }),
}))
vi.mock('@/features/portfolios/services/portfolios-access', () => ({ portfoliosClientScope: async () => ({ companyId: 'c' }) }))
vi.mock('@/features/portfolios/services/portfolio-badges', () => ({ portfolioBadges: async () => new Map() }))
vi.mock('@/features/portfolios/services/settings-service', () => ({ getReturnSettings: async () => ({ ativa: false }) }))
vi.mock('@/features/purchase-history/services/purchase-history-service', () => ({ purchaseHistoryAvailability: mocks.availability, lastProductPurchases: mocks.last }))

import { listPortfoliosClientIds, listPortfoliosClients } from '@/features/portfolios/services/portfolio-clients-service'
import { portfoliosClientsQuerySchema } from '@/features/portfolios/schemas'
import { toolJsonSchema } from '@/features/mcp/tool-json-schema'
import { GET } from '@/app/api/[slug]/portfolios/clients/route'
import { AuthorizationError } from '@/lib/auth/errors'

const PNEU = '64b00000000000000000e001'
const C1 = '64b0000000000000000000a1'
const C2 = '64b0000000000000000000a2'
const NOW = new Date('2026-11-24T12:00:00.000Z')
const CONTEXT = { source: { id: '64b0000000000000000000f1', nome: 'API de entrada', conector: 'api' } }
const query = (raw: Record<string, unknown> = {}) => portfoliosClientsQuerySchema.parse(raw)
const client = (id: string) => ({ _id: new Types.ObjectId(id), razaoSocial: `Cliente ${id.slice(-2)}`, nomeFantasia: null, cidade: 'Uberlândia', uf: 'MG', filialId: null, vendedorId: null, ultimaCompraEm: null })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows = []
  mocks.availability.mockResolvedValue({ disponivel: true, context: CONTEXT })
  mocks.last.mockResolvedValue(
    new Map([
      [C1, { productId: PNEU, mes: '2026-10', ultimaCompraEm: new Date('2026-10-23T00:00:00Z') }],
      [C2, { productId: PNEU, mes: '2026-09', ultimaCompraEm: null }],
    ]),
  )
})

describe('tela Carteiras: filtro "Comprou o produto"', () => {
  it('só os clientes que compraram algum dos produtos no período; a linha traz o produto, o dia e o mês', async () => {
    mocks.rows = [client(C1), client(C2)]
    const result = await listPortfoliosClients(companyCtx(['diretoria']), query({ produtos: [PNEU], meses: '6' }), NOW)

    expect(mocks.last).toHaveBeenCalledWith(expect.objectContaining({ context: CONTEXT, productIds: [PNEU], meses: 6 }))
    const [[filter]] = mocks.find.mock.calls as unknown as [[{ $and: Array<Record<string, unknown>> }]]
    expect(filter.$and).toContainEqual({ _id: { $in: [new Types.ObjectId(C1), new Types.ObjectId(C2)] } })
    expect(result.items[0]!.compraProduto).toEqual({ produto: 'PNEU 295/80 R22.5 X MULTI Z2', em: '2026-10-23T00:00:00.000Z', mes: '2026-10' })
    expect(result.items[1]!.compraProduto).toEqual({ produto: 'PNEU 295/80 R22.5 X MULTI Z2', em: null, mes: '2026-09' })
    expect(result.historicoCompras).toEqual({ disponivel: true, motivo: null })
  })

  it('"Selecionar todos do filtro" segue o mesmo filtro', async () => {
    mocks.rows = [client(C1)]
    await listPortfoliosClientIds(companyCtx(['diretoria']), query({ produtos: [PNEU] }), NOW)
    expect(mocks.last).toHaveBeenCalledWith(expect.objectContaining({ meses: 12 }))
    const [[filter]] = mocks.find.mock.calls as unknown as [[{ $and: Array<Record<string, unknown>> }]]
    expect(filter.$and).toContainEqual({ _id: { $in: [new Types.ObjectId(C1), new Types.ObjectId(C2)] } })
  })

  it('sem o filtro, nada é lido do histórico e a linha não tem a compra do produto', async () => {
    mocks.rows = [client(C2)]
    const result = await listPortfoliosClients(companyCtx(['diretoria']), query(), NOW)
    expect(mocks.last).not.toHaveBeenCalled()
    expect(result.items[0]).not.toHaveProperty('compraProduto')
  })

  it('histórico de compras fora do ar: o filtro não traz ninguém e a resposta explica o motivo', async () => {
    mocks.availability.mockResolvedValue({ disponivel: false, configurada: false, motivo: 'Configure o histórico de compras em Fontes de dados.' })
    const result = await listPortfoliosClients(companyCtx(['diretoria']), query({ produtos: [PNEU] }), NOW)
    expect(mocks.last).not.toHaveBeenCalled()
    const [[filter]] = mocks.find.mock.calls as unknown as [[{ $and: Array<Record<string, unknown>> }]]
    expect(filter.$and).toContainEqual({ _id: { $in: [] } })
    expect(result.historicoCompras).toEqual({ disponivel: false, motivo: 'Configure o histórico de compras em Fontes de dados.' })
  })

  it('período fora de 3, 6, 12 ou 24 meses é recusado; o padrão é 12; até 50 produtos', () => {
    expect(query({ produtos: [PNEU] }).meses).toBe(12)
    expect(portfoliosClientsQuerySchema.safeParse({ meses: '5' }).success).toBe(false)
    expect(portfoliosClientsQuerySchema.safeParse({ produtos: Array.from({ length: 51 }, () => PNEU) }).success).toBe(false)
  })

  it('o schema das ferramentas mostra os períodos aceitos e o padrão; a mensagem de erro lista os valores (ZC-60)', () => {
    const schema = toolJsonSchema(portfoliosClientsQuerySchema) as { properties: { meses: { enum?: number[]; default?: number } } }
    expect(schema.properties.meses.enum).toEqual([3, 6, 12, 24])
    expect(schema.properties.meses.default).toBe(12)
    expect(portfoliosClientsQuerySchema.safeParse({ meses: '5' }).error?.issues[0].message).toBe('Período inválido: use 3, 6, 12, 24 meses')
  })

  it('rota: 404 para slug inexistente/sem acesso; com acesso, lê produtos e meses da query', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    const params = { params: Promise.resolve({ slug: 'nao-existe' }) }
    expect((await GET(new NextRequest(`http://x/api/nao-existe/portfolios/clients?produtos=${PNEU}&meses=3`), params)).status).toBe(404)
    expect(mocks.last).not.toHaveBeenCalled()

    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria']))
    const res = await GET(new NextRequest(`http://x/api/acme/portfolios/clients?produtos=${PNEU}&meses=3`), { params: Promise.resolve({ slug: 'acme' }) })
    expect(res.status).toBe(200)
    expect(mocks.last).toHaveBeenCalledWith(expect.objectContaining({ productIds: [PNEU], meses: 3 }))
  })
})
