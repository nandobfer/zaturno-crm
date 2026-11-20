import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  clients: [] as Array<Record<string, unknown>>,
  conversations: [] as Array<Record<string, unknown>>,
  clientFind: vi.fn(),
  countDocuments: vi.fn(),
  contactFind: vi.fn(),
  pendingRequests: [] as Array<Record<string, unknown>>,
}))

/** Consulta encadeável do Mongoose devolvendo `rows` (com skip/limit aplicados). */
const chain = (rows: () => unknown[]) => {
  let skip = 0
  let limit = Infinity
  const query = {
    select: () => query,
    sort: () => query,
    skip: (n: number) => ((skip = n), query),
    limit: (n: number) => ((limit = n), query),
    lean: () => Promise.resolve(rows().slice(skip, skip + limit)),
  }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/PortfolioRequest', () => ({ PortfolioRequest: { find: () => chain(() => mocks.pendingRequests ?? []) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { exists: vi.fn(async () => true), find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    find: (filter: Record<string, unknown>) => {
      mocks.clientFind(filter)
      const and = (filter.$and as Array<Record<string, { $in?: unknown[]; $nin?: unknown[] }>>) ?? []
      const ids = and.find((part) => part._id)?._id
      return chain(() =>
        mocks.clients.filter((client) => {
          const id = String(client._id)
          if (ids?.$in) return ids.$in.map(String).includes(id)
          if (ids?.$nin) return !ids.$nin.map(String).includes(id)
          return true
        }),
      )
    },
    countDocuments: mocks.countDocuments,
    distinct: vi.fn(async () => mocks.clients.map((client) => client.cidade ?? null)),
  },
}))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: (filter: Record<string, unknown>) => chain(() => mocks.contactFind(filter)) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: () => chain(() => mocks.conversations) } }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map([['444444444444444444444444', 'Ana']])) }))
vi.mock('@/features/users/services/company-members', () => ({ isCompanyMember: vi.fn(async () => true) }))
vi.mock('@/features/clients/services/purchase-status-service', () => ({
  getPurchaseRules: vi.fn(async () => ({})),
  clientPurchaseStatus: vi.fn(() => ({ status: 'inativo' })),
}))

import { assertClientPlacement, clientScopeFilter } from '@/features/clients/services/client-access'
import { listClientBolsao } from '@/features/clients/services/client-bolsao-service'
import { GET as bolsaoRoute } from '@/app/api/[slug]/clients/bolsao/route'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { AuthorizationError } from '@/lib/auth/errors'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, sellerWithBolsaoCtx, vinculo } from '../../helpers/auth'

const QUERY = { offset: 0, limit: 50 }
const id = (n: number) => new Types.ObjectId(n.toString(16).padStart(24, '0'))

function managerWithoutBolsao() {
  const role = makeRoleRow('gerente', { permissoes: getBootstrapRolePermissions('gerente').filter((key) => key !== 'conversations.bolsao') })
  return buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [role] })), makeCompany())!
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clients = []
  mocks.conversations = []
  mocks.countDocuments.mockResolvedValue(0)
  mocks.contactFind.mockReturnValue([])
})

describe('acesso ao Bolsão em Clientes (critérios de aceite)', () => {
  it('vendedor SEM "Ver o Bolsão" vê só os próprios clientes; com ela, também os sem vendedor das filiais', async () => {
    const without = await clientScopeFilter(companyCtx(['vendedor']))
    expect(JSON.stringify(without.vendedorId)).not.toContain('null')
    expect(String((without.vendedorId as { $in: unknown[] }).$in[0])).toBe(IDS.user)
    const withBolsao = await clientScopeFilter(sellerWithBolsaoCtx())
    expect((withBolsao.vendedorId as { $in: unknown[] }).$in).toContain(null)
  })

  it('perfil sem carteira restrita e sem a permissão continua vendo os clientes da filial (sem restrição de vendedor)', async () => {
    expect(await clientScopeFilter(managerWithoutBolsao())).not.toHaveProperty('vendedorId')
  })

  it('cadastro sem vendedor: 403 para carteira restrita sem "Ver o Bolsão"; liberado com ela', async () => {
    await expect(assertClientPlacement(companyCtx(['vendedor']), { filialId: IDS.branch1, vendedorId: null })).rejects.toMatchObject({ status: 403, code: 'OUT_OF_SCOPE' })
    await expect(assertClientPlacement(sellerWithBolsaoCtx(), { filialId: IDS.branch1, vendedorId: null })).resolves.toBeUndefined()
  })
})

describe('lista do Bolsão de clientes', () => {
  it('sem "Ver o Bolsão" → 403', async () => {
    await expect(listClientBolsao(companyCtx(['vendedor']), QUERY)).rejects.toMatchObject({ status: 403 })
  })

  it('só clientes sem dono das filiais do usuário; conversa esperando primeiro (mais antiga antes), depois pelo tempo no Bolsão', async () => {
    mocks.clients = [
      { _id: id(1), razaoSocial: 'Sem conversa', cidade: 'Toledo', filialId: null, bolsao: { desde: new Date('2026-10-01'), motivo: 'devolvido', deUserId: new Types.ObjectId('444444444444444444444444') } },
      { _id: id(2), razaoSocial: 'Esperando há menos', cidade: 'Cascavel', filialId: null, bolsao: { desde: new Date('2026-09-01'), motivo: 'nunca_teve_dono', deUserId: null } },
      { _id: id(3), razaoSocial: 'Esperando há mais', cidade: 'Toledo', filialId: null, bolsao: null },
    ]
    mocks.conversations = [
      { _id: id(30), clientId: id(3), bolsaoDesde: new Date('2026-10-10') },
      { _id: id(20), clientId: id(2), bolsaoDesde: new Date('2026-10-15') },
    ]
    mocks.countDocuments.mockResolvedValue(1)
    const result = await listClientBolsao(sellerWithBolsaoCtx(), QUERY)
    expect(result.items.map((item) => item.razaoSocial)).toEqual(['Esperando há mais', 'Esperando há menos', 'Sem conversa'])
    expect(result.items[0]!.conversaEsperando).toEqual({ id: String(id(30)), desde: '2026-10-10T00:00:00.000Z' })
    expect(result.items[2]).toMatchObject({ motivo: 'devolvido', motivoTexto: 'Devolvido por Ana', conversaEsperando: null })
    // Cliente ainda sem marca conta como "Nunca teve dono".
    expect(result.items[0]).toMatchObject({ motivo: 'nunca_teve_dono', motivoTexto: 'Nunca teve dono' })
    expect(result).toMatchObject({ total: 3, nextOffset: null })
    // Opções do filtro de cidade: as cidades do Bolsão, sem repetir, em ordem alfabética.
    expect(result.cidades).toEqual(['Cascavel', 'Toledo'])
    // Base: empresa + filiais do escopo + sem dono (a carteira não restringe).
    const base = (mocks.clientFind.mock.calls[0]![0].$and as Array<Record<string, unknown>>)[0]!.$and as Array<Record<string, unknown>>
    expect(base[0]).toMatchObject({ vendedorId: null })
    expect(String(base[0]!.companyId)).toBe(IDS.companyA)
    expect(JSON.stringify(base[0])).toContain(IDS.branch1)
  })

  it('busca pelo celular encontra o cliente do contato, dentro do Bolsão da pessoa (#129)', async () => {
    mocks.contactFind.mockReturnValue([{ clientId: id(5) }])
    await listClientBolsao(sellerWithBolsaoCtx(), { ...QUERY, busca: '11999990001' })
    expect(mocks.contactFind).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, arquivadoEm: null }))
    const [base, search] = (mocks.clientFind.mock.calls[0]![0].$and as Array<Record<string, unknown>>)[0]!.$and as Array<Record<string, unknown>>
    expect(base).toMatchObject({ vendedorId: null })
    expect(search).toEqual({ $or: [{ busca: expect.any(RegExp) }, { _id: { $in: [id(5)] } }] })
  })

  it('"Com conversa esperando" traz só quem tem conversa no Bolsão do Atendimento', async () => {
    mocks.clients = [
      { _id: id(1), razaoSocial: 'Sem conversa', filialId: null, bolsao: null },
      { _id: id(2), razaoSocial: 'Esperando', filialId: null, bolsao: null },
    ]
    mocks.conversations = [{ _id: id(20), clientId: id(2), bolsaoDesde: new Date('2026-10-15') }]
    const result = await listClientBolsao(sellerWithBolsaoCtx(), { ...QUERY, esperando: '1' })
    expect(result.items.map((item) => item.razaoSocial)).toEqual(['Esperando'])
    expect(mocks.countDocuments).not.toHaveBeenCalled()
  })

  it('GET /api/{slug}/clients/bolsao: 404 para slug inexistente/sem acesso e 403 sem a permissão', async () => {
    const req = new NextRequest('http://x/api/acme/clients/bolsao?motivo=devolvido')
    const params = { params: Promise.resolve({ slug: 'acme' }) }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await bolsaoRoute(req, params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    expect((await bolsaoRoute(req, params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValueOnce(sellerWithBolsaoCtx())
    const res = await bolsaoRoute(req, params)
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ items: [], total: 0, nextOffset: null, cidades: [] })
  })
})
