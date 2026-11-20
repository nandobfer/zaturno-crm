import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * Trilha de auditoria global (T099): `GET /api/audit-logs` com `audit.view`, filtros → consulta
 * Mongo (inclusive empresas e "global" = companyId nulo), paginação e nomes resolvidos.
 */

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  find: vi.fn(),
  countDocuments: vi.fn(),
  rows: [] as Array<Record<string, unknown>>,
  query: { sort: vi.fn(), skip: vi.fn(), limit: vi.fn() },
}))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/db/models/AuditLog', () => ({
  ACOES_AUDITORIA: ['LOGIN', 'LOGOUT', 'CRIAR', 'ATUALIZAR', 'EXCLUIR', 'MOVER', 'ATRIBUIR', 'APROVAR', 'DEVOLVER', 'ABORTAR', 'IMPORTAR', 'OPT_OUT', 'EXECUTAR'],
  AuditLog: { find: mocks.find, countDocuments: mocks.countDocuments },
}))
vi.mock('@/lib/db/models/User', () => ({
  User: { find: () => ({ lean: async () => [{ _id: USER_ID, nome: 'Maria' }] }) },
}))
vi.mock('@/lib/db/models/Company', () => ({
  Company: { find: () => ({ lean: async () => [{ _id: COMPANY_ID, nome: 'Acme' }] }) },
}))

const USER_ID = vi.hoisted(() => 'bbbbbbbbbbbbbbbbbbbbbbbb')
const COMPANY_ID = vi.hoisted(() => 'aaaaaaaaaaaaaaaaaaaaaaaa')

import { GET } from '@/app/api/audit-logs/route'
import { buildAuthContext } from '@/lib/auth/context'
import { makeRoleRow, makeUser } from '../../helpers/auth'

const caller = (permissoes: string[]) =>
  buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('custom', { _id: 'c'.repeat(24), posicao: 1, permissoes })] }))
const noParams = { params: Promise.resolve({}) as Promise<Record<string, never>> }
const get = (qs = '') => GET(new NextRequest(`http://localhost/api/audit-logs${qs}`), noParams)
const lastFilter = () => mocks.find.mock.calls.at(-1)?.[0] as Record<string, unknown>

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows = [
    { _id: 'log1', userId: USER_ID, companyId: COMPANY_ID, entidade: 'Cliente', entidadeId: 'x', acao: 'CRIAR', timestamp: new Date('2026-09-01T10:00:00Z') },
    { _id: 'log2', userId: 'desconhecido', companyId: null, entidade: 'Empresa', entidadeId: 'y', acao: 'ATUALIZAR', timestamp: new Date('2026-09-02T10:00:00Z') },
  ]
  const chain = {
    sort: mocks.query.sort.mockImplementation(() => chain),
    skip: mocks.query.skip.mockImplementation(() => chain),
    limit: mocks.query.limit.mockImplementation(() => chain),
    lean: async () => mocks.rows,
  }
  mocks.find.mockReturnValue(chain)
  mocks.countDocuments.mockResolvedValue(42)
  mocks.getAuthContext.mockResolvedValue(caller(['audit.view']))
})

describe('GET /api/audit-logs', () => {
  it('403 sem audit.view', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['users.view']))
    expect((await get()).status).toBe(403)
    expect(mocks.find).not.toHaveBeenCalled()
  })

  it('lista paginada do mais recente, com nomes de usuário e empresa resolvidos', async () => {
    const res = await get('?page=3&limit=20')
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data).toMatchObject({ total: 42, page: 3, limit: 20 })
    expect(mocks.query.sort).toHaveBeenCalledWith({ timestamp: -1 })
    expect(mocks.query.skip).toHaveBeenCalledWith(40)
    expect(mocks.query.limit).toHaveBeenCalledWith(20)
    expect(data.items[0]).toMatchObject({ id: 'log1', usuarioNome: 'Maria', companyId: COMPANY_ID, empresaNome: 'Acme' })
    expect(data.items[1]).toMatchObject({ usuarioNome: null, companyId: null, empresaNome: null })
    expect(lastFilter()).toEqual({})
  })

  it('traduz os filtros para a consulta Mongo (empresa "global" → companyId nulo)', async () => {
    await get(`?de=2026-09-01T00:00:00.000Z&ate=2026-09-30T23:59:59.999Z&usuarios=${USER_ID},u2&acao=CRIAR&acao=EXCLUIR&entidade=Cliente&empresa=${COMPANY_ID},global`)
    const filter = lastFilter()
    expect(filter.timestamp).toEqual({ $gte: new Date('2026-09-01T00:00:00.000Z'), $lte: new Date('2026-09-30T23:59:59.999Z') })
    expect(filter.userId).toEqual({ $in: [USER_ID, 'u2'] })
    expect(filter.acao).toEqual({ $in: ['CRIAR', 'EXCLUIR'] })
    expect(filter.entidade).toEqual({ $in: ['Cliente'] })
    const companies = (filter.companyId as { $in: unknown[] }).$in
    expect(companies.map((value) => (value === null ? null : String(value)))).toEqual([COMPANY_ID, null])
    expect(mocks.countDocuments).toHaveBeenCalledWith(filter)
  })

  it('400 para limite acima de 100, ação ou empresa inválidas', async () => {
    expect((await get('?limit=101')).status).toBe(400)
    expect((await get('?acao=INVENTADA')).status).toBe(400)
    expect((await get('?empresa=nao-e-id')).status).toBe(400)
    expect(mocks.find).not.toHaveBeenCalled()
  })
})
