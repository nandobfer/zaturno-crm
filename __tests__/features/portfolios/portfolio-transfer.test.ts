import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'
import { findChain, matchesFilter } from '../../helpers/mongo-filter'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  clients: [] as Array<Record<string, unknown>>,
  conversations: [] as Array<Record<string, unknown>>,
  requests: [] as Array<Record<string, unknown>>,
  scopes: new Map<string, null | 'global' | string[]>(),
  setClientSeller: vi.fn(),
  reassignOpenLeads: vi.fn(),
  handOver: vi.fn(),
  evaluate: vi.fn(),
  audit: vi.fn(),
  notify: vi.fn(),
  publish: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    find: (filter: Record<string, unknown>) => findChain(() => mocks.clients, filter),
    findOne: (filter: Record<string, unknown>) => {
      const found = mocks.clients.find((client) => matchesFilter(client, filter)) ?? null
      const chain = { select: () => chain, lean: async () => found }
      return chain
    },
  },
}))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: (filter: Record<string, unknown>) => findChain(() => mocks.conversations, filter) } }))
vi.mock('@/lib/db/models/PortfolioRequest', () => ({
  PortfolioRequest: {
    create: async (doc: Record<string, unknown>) => {
      const pending = mocks.requests.some((row) => row.tipo === doc.tipo && row.status === 'aguardando' && (doc.tipo === 'cliente' ? String(row.clientId) === String(doc.clientId) : String(row.solicitanteId) === String(doc.solicitanteId)))
      if (pending) throw Object.assign(new Error('E11000'), { code: 11000 })
      const row = { _id: new Types.ObjectId(), status: 'aguardando', quantidade: null, cidades: [], clientesRecebidos: 0, createdAt: new Date(), ...doc, solicitanteId: new Types.ObjectId(String(doc.solicitanteId)) }
      mocks.requests.push(row)
      return { toObject: () => row }
    },
    findOne: (filter: Record<string, unknown>) => ({ lean: async () => mocks.requests.find((row) => matchesFilter(row, filter)) ?? null }),
    findOneAndUpdate: (filter: Record<string, unknown>, update: { $set?: Record<string, unknown>; $inc?: Record<string, number> }) => ({
      lean: async () => {
        const row = mocks.requests.find((item) => matchesFilter(item, filter))
        if (!row) return null
        Object.assign(row, update.$set ?? {})
        for (const [key, value] of Object.entries(update.$inc ?? {})) row[key] = Number(row[key] ?? 0) + value
        return row
      },
    }),
  },
}))
vi.mock('@/features/conversations/services/portfolio-effects', () => ({ setClientSeller: mocks.setClientSeller, reassignOpenLeads: mocks.reassignOpenLeads, SYSTEM_ACTOR: { userId: 'system' } }))
vi.mock('@/features/conversations/services/conversation-transfer', () => ({ handOverConversation: mocks.handOver }))
vi.mock('@/features/conversations/services/conversation-assignment', () => ({ evaluateConversationOwner: mocks.evaluate }))
vi.mock('@/features/conversations/services/seller-eligibility', () => ({
  eligibleSellerScope: vi.fn(async (_companyId: string, userId: string) => mocks.scopes.get(userId) ?? null),
  scopeCoversBranch: (scope: null | 'global' | string[], filialId: string | null) => (scope === null ? false : scope === 'global' ? true : filialId !== null && scope.includes(filialId)),
  isEligibleSeller: vi.fn(async (_companyId: string, userId: string, filialId: string | null) => {
    const scope = mocks.scopes.get(userId) ?? null
    return scope === 'global' || (Array.isArray(scope) && filialId !== null && scope.includes(filialId))
  }),
}))
vi.mock('@/features/portfolios/services/events', () => ({ publishPortfoliosChanged: mocks.publish, notifyRequest: mocks.notify }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map([[JOAO, 'João'], [MARIA, 'Maria'], [ANA, 'Ana']])) }))
vi.mock('@/features/users/services/company-members', () => ({ isCompanyMember: vi.fn(async () => true), listCompanyMembers: vi.fn(async () => []) }))

import { moveClientsTo, previewTransfer, transferClients } from '@/features/portfolios/services/portfolio-transfer-service'
import { approveRequest, fulfillRequest, rejectRequest, requestClient, requestMoreClients } from '@/features/portfolios/services/request-service'
import { POST as transferRoute } from '@/app/api/[slug]/portfolios/transfer/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

const JOAO = 'a1a1a1a1a1a1a1a1a1a1a1a1'
const MARIA = 'b2b2b2b2b2b2b2b2b2b2b2b2'
const ANA = 'c3c3c3c3c3c3c3c3c3c3c3c3'
const CASCAVEL = IDS.branch1
const TOLEDO = IDS.branch2
const oid = (value: string) => new Types.ObjectId(value)
const id = (n: number) => new Types.ObjectId(n.toString(16).padStart(24, '0'))

/** Vendedor com "Ver o Bolsão" e "Pedir para minha carteira" (o de fábrica vem sem as duas). */
function sellerWithBolsaoCtx(filiais: string[], userId: string = IDS.user) {
  const role = makeRoleRow('vendedor', { permissoes: [...getBootstrapRolePermissions('vendedor'), 'conversations.bolsao', 'clients.portfolio.request'] })
  return buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, filiais)], { _id: { toString: () => userId }, cargos: [role] })), makeCompany())!
}

function client(n: number, filialId: string, vendedorId: string | null) {
  return { _id: id(n), companyId: oid(IDS.companyA), razaoSocial: `Cliente ${n}`, cidade: 'Toledo', uf: 'PR', filialId: oid(filialId), vendedorId: vendedorId ? oid(vendedorId) : null }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clients = []
  mocks.conversations = []
  mocks.requests = []
  mocks.scopes = new Map([[MARIA, [CASCAVEL]], [JOAO, [CASCAVEL]], [ANA, [CASCAVEL, TOLEDO]], [IDS.user, [CASCAVEL]]])
  mocks.setClientSeller.mockImplementation(async (_companyId: string, clientId: Types.ObjectId, sellerId: string | null) => {
    const row = mocks.clients.find((item) => String(item._id) === String(clientId))
    if (!row) return false
    row.vendedorId = sellerId ? oid(sellerId) : null
    return true
  })
  mocks.handOver.mockResolvedValue(true)
  mocks.evaluate.mockResolvedValue('atribuida')
  mocks.reassignOpenLeads.mockResolvedValue(1)
})

describe('transferência em lote (issue #88)', () => {
  it('critério 1: 30 clientes de João vão para Maria, com as conversas abertas', async () => {
    mocks.clients = Array.from({ length: 30 }, (_, index) => client(index + 1, CASCAVEL, JOAO))
    mocks.conversations = mocks.clients.map((row, index) => ({ _id: id(500 + index), companyId: oid(IDS.companyA), clientId: row._id, responsavelId: oid(JOAO) }))
    const result = await transferClients(companyCtx(['gerente']), { clientIds: mocks.clients.map((row) => String(row._id)), paraId: MARIA })
    expect(result).toEqual({ transferidos: 30, conversas: 30, ignorados: [] })
    expect(mocks.clients.every((row) => String(row.vendedorId) === MARIA)).toBe(true)
    expect(mocks.setClientSeller).toHaveBeenCalledWith(IDS.companyA, expect.anything(), MARIA, { userId: IDS.user, authId: 'auth-1' }, 'transferencia')
    expect(mocks.handOver).toHaveBeenCalledTimes(30)
    expect(mocks.reassignOpenLeads).toHaveBeenCalledTimes(30)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Carteira', acao: 'TRANSFERIR', depois: expect.objectContaining({ transferidos: 30 }) }))
  })

  it('cliente de filial sem acesso do destino fica de fora e a prévia diz quantos; sem dono vira "Atribuído"', async () => {
    const ctx = companyCtx(['diretoria'], [])
    mocks.clients = [client(1, CASCAVEL, JOAO), client(2, TOLEDO, JOAO), client(3, CASCAVEL, null)]
    const preview = await previewTransfer(ctx, { clientIds: mocks.clients.map((row) => String(row._id)), paraId: MARIA })
    expect(preview).toMatchObject({ elegiveis: 2, foraDaFilial: 1, paraNome: 'Maria' })
    expect(preview.origens.map((origin) => origin.nome).sort()).toEqual(['Bolsão', 'João'])
    const result = await transferClients(ctx, { clientIds: mocks.clients.map((row) => String(row._id)), paraId: MARIA })
    expect(result.transferidos).toBe(2)
    expect(result.ignorados).toEqual([{ id: String(id(2)), motivo: 'fora_da_filial' }])
    expect(mocks.setClientSeller).toHaveBeenCalledWith(IDS.companyA, id(3), MARIA, expect.anything(), 'atribuicao')
  })

  it('critério 5: o gerente de Cascavel não transfere clientes de Toledo (fora do escopo)', async () => {
    mocks.clients = [client(1, TOLEDO, JOAO)]
    const result = await transferClients(companyCtx(['gerente'], [CASCAVEL]), { clientIds: [String(id(1))], paraId: ANA })
    expect(result).toMatchObject({ transferidos: 0, ignorados: [{ id: String(id(1)), motivo: 'fora_do_escopo' }] })
    expect(mocks.setClientSeller).not.toHaveBeenCalled()
  })

  it('sem "Transferir clientes" a transferência é recusada (403)', async () => {
    await expect(transferClients(companyCtx(['vendedor']), { clientIds: [String(id(1))], paraId: MARIA })).rejects.toMatchObject({ status: 403 })
  })

  it('rota: 404 para slug inexistente/sem acesso, 403 sem a permissão e 200', async () => {
    const req = () => new NextRequest('http://localhost/api/acme/portfolios/transfer', { method: 'POST', body: JSON.stringify({ clientIds: [String(id(1))], paraId: MARIA }) })
    const params = { params: Promise.resolve({ slug: 'acme' }) }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await transferRoute(req(), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    expect((await transferRoute(req(), params)).status).toBe(403)
    mocks.clients = [client(1, CASCAVEL, JOAO)]
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['gerente']))
    expect((await transferRoute(req(), params)).status).toBe(200)
  })
})

describe('pedidos de carteira (issue #88)', () => {
  it('critério 4: com um pedido aguardando, outro vendedor não pede o mesmo cliente', async () => {
    mocks.clients = [client(1, CASCAVEL, null)]
    const first = await requestClient(sellerWithBolsaoCtx([CASCAVEL]), { clientId: String(id(1)), motivo: 'Já atendo o grupo deste cliente' })
    expect(first.statusTexto).toBe('Aguardando aprovação')
    await expect(requestClient(sellerWithBolsaoCtx([CASCAVEL], MARIA), { clientId: String(id(1)), motivo: 'Quero este cliente também' })).rejects.toMatchObject({ status: 409, code: 'REQUEST_PENDING' })
  })

  it('sem "Ver o Bolsão" o pedido de um cliente é recusado (403)', async () => {
    const role = makeRoleRow('vendedor', { permissoes: ['clients.view', 'clients.portfolio', 'clients.portfolio.request'] })
    const ctx = buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [CASCAVEL])], { cargos: [role] })), makeCompany())!
    await expect(requestClient(ctx, { clientId: String(id(1)), motivo: 'Já atendo o grupo deste cliente' })).rejects.toMatchObject({ status: 403 })
  })

  it('aprovar: o cliente vai para quem pediu ("Pedido aprovado"); recusar exige motivo e mantém o dono', async () => {
    mocks.clients = [client(1, CASCAVEL, null), client(2, CASCAVEL, null)]
    const pedido = await requestClient(sellerWithBolsaoCtx([CASCAVEL]), { clientId: String(id(1)), motivo: 'Já atendo o grupo deste cliente' })
    const approved = await approveRequest(companyCtx(['gerente']), pedido.id)
    expect(approved.status).toBe('aprovado')
    expect(mocks.setClientSeller).toHaveBeenCalledWith(IDS.companyA, id(1), IDS.user, expect.anything(), 'pedido')
    expect(mocks.notify).toHaveBeenCalledWith(IDS.companyA, [IDS.user], expect.objectContaining({ acao: 'aprovado' }))

    const second = await requestClient(sellerWithBolsaoCtx([CASCAVEL]), { clientId: String(id(2)), motivo: 'Cliente pediu para trocar de vendedor' })
    mocks.setClientSeller.mockClear()
    const rejected = await rejectRequest(companyCtx(['gerente']), second.id, { motivo: 'Cliente está em negociação com o João' })
    expect(rejected).toMatchObject({ status: 'recusado', motivoRecusa: 'Cliente está em negociação com o João' })
    expect(mocks.setClientSeller).not.toHaveBeenCalled()
  })

  it('o gerente de Toledo não decide o pedido de um cliente de Cascavel (404)', async () => {
    mocks.clients = [client(1, CASCAVEL, null)]
    const pedido = await requestClient(sellerWithBolsaoCtx([CASCAVEL]), { clientId: String(id(1)), motivo: 'Já atendo o grupo deste cliente' })
    await expect(approveRequest(companyCtx(['gerente'], [TOLEDO]), pedido.id)).rejects.toMatchObject({ status: 404 })
  })

  it('critério 5.1: pedido de 10 em Toledo, o gerente atribui 8 → Atendido com "8 clientes recebidos"', async () => {
    const seller = sellerWithBolsaoCtx([CASCAVEL])
    const pedido = await requestMoreClients(seller, { motivo: 'Minha carteira ficou pequena', quantidade: 10, cidades: ['Toledo'] })
    expect(pedido.statusTexto).toBe('Aguardando')
    await expect(requestMoreClients(seller, { motivo: 'Outro pedido de clientes', cidades: [] })).rejects.toMatchObject({ status: 409 })
    mocks.clients = Array.from({ length: 8 }, (_, index) => client(index + 1, CASCAVEL, null))
    const { pedido: done, resultado } = await fulfillRequest(companyCtx(['gerente']), pedido.id, mocks.clients.map((row) => String(row._id)))
    expect(resultado.transferidos).toBe(8)
    expect(done).toMatchObject({ status: 'atendido', clientesRecebidos: 8 })
    expect(mocks.clients.every((row) => String(row.vendedorId) === IDS.user)).toBe(true)
    expect(mocks.setClientSeller).toHaveBeenCalledWith(IDS.companyA, expect.anything(), IDS.user, expect.anything(), 'atribuicao')
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'PedidoCarteira', acao: 'ATENDER' }))
  })

  it('moveClientsTo com "só sem dono" ignora o cliente que ganhou dono no meio do caminho', async () => {
    const row = client(1, CASCAVEL, JOAO)
    const result = await moveClientsTo(companyCtx(['gerente']), [row as never], MARIA, { onlyUnowned: true })
    expect(result.ignorados).toEqual([{ id: String(id(1)), motivo: 'alterado' }])
  })
})
