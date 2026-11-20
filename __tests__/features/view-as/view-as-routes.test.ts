import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireRealAdministrator: vi.fn(),
  getAuthContext: vi.fn(),
  search: vi.fn(),
  roles: vi.fn(),
  branches: vi.fn(),
  record: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireRealAdministrator: mocks.requireRealAdministrator, getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/features/view-as/services/view-as-service', () => ({
  searchViewAsUsers: mocks.search,
  listViewAsRoles: mocks.roles,
  listViewAsBranches: mocks.branches,
  recordViewAsEvent: mocks.record,
}))

import { GET as getUsers } from '@/app/api/view-as/users/route'
import { GET as getBranches } from '@/app/api/view-as/branches/route'
import { POST as postEvent } from '@/app/api/view-as/events/route'
import { buildAuthContext } from '@/lib/auth/context'
import { DomainError } from '@/lib/auth/company-route'
import { AuthorizationError } from '@/lib/auth/errors'
import { makeUser } from '../../helpers/auth'

const noParams = { params: Promise.resolve({} as Record<string, never>) }
const admin = buildAuthContext(makeUser(['admin']))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireRealAdministrator.mockResolvedValue(admin)
})

describe('GET /api/view-as/users', () => {
  it('devolve os primeiros 20 usuários ativos em PaginatedResponse, com a busca opcional', async () => {
    mocks.search.mockResolvedValue({ items: [{ id: 'u1', nome: 'Ana', email: 'ana@x.com', cargos: [] }], total: 1 })
    const res = await getUsers(new NextRequest('http://x/api/view-as/users?q=jose'), noParams)
    expect(res.status).toBe(200)
    expect(mocks.search).toHaveBeenCalledWith({ q: 'jose', limit: 20 })
    expect(await res.json()).toEqual({
      success: true,
      data: [{ id: 'u1', nome: 'Ana', email: 'ana@x.com', cargos: [] }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    })
    expect(mocks.getAuthContext).not.toHaveBeenCalled()
  })

  it('quem não tem o coringa real recebe 403', async () => {
    mocks.requireRealAdministrator.mockRejectedValue(new AuthorizationError(403, 'Apenas administradores', [], 'VIEW_AS_FORBIDDEN'))
    const res = await getUsers(new NextRequest('http://x/api/view-as/users'), noParams)
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('VIEW_AS_FORBIDDEN')
    expect(mocks.search).not.toHaveBeenCalled()
  })

  it('limite acima de 20 é recusado (400)', async () => {
    const res = await getUsers(new NextRequest('http://x/api/view-as/users?limit=500'), noParams)
    expect(res.status).toBe(400)
  })
})

describe('GET /api/view-as/branches', () => {
  it('empresa inexistente ou inativa → 404 genérica', async () => {
    mocks.branches.mockRejectedValue(new DomainError(404, 'Não encontrado'))
    const res = await getBranches(new NextRequest('http://x/api/view-as/branches?slug=nao-existe'), noParams)
    expect(res.status).toBe(404)
  })

  it('sem empresa informada → 400', async () => {
    const res = await getBranches(new NextRequest('http://x/api/view-as/branches'), noParams)
    expect(res.status).toBe(400)
  })
})

describe('POST /api/view-as/events', () => {
  const post = (body: unknown) => new NextRequest('http://x/api/view-as/events', { method: 'POST', body: JSON.stringify(body) })

  it('registra início/troca/fim com o usuário real', async () => {
    const res = await postEvent(post({ evento: 'inicio', viewAs: { tipo: 'usuario', userId: 'u2' }, slug: 'acme' }), noParams)
    expect(res.status).toBe(204)
    expect(mocks.record).toHaveBeenCalledWith(admin, { evento: 'inicio', viewAs: { tipo: 'usuario', userId: 'u2' }, slug: 'acme' })
  })

  it('simulação fora do formato → 400', async () => {
    const res = await postEvent(post({ evento: 'inicio', viewAs: { tipo: 'root' } }), noParams)
    expect(res.status).toBe(400)
    expect(mocks.record).not.toHaveBeenCalled()
  })
})
