import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * Rotas do convite por e-mail (ZC-82): reenviar na Administração (`users.edit`) e na empresa (`company.users.edit`,
 * empresa pelo slug com a 404 genérica), e a disponibilidade para os formulários de cadastro.
 */

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  requireCompany: vi.fn(),
  resendUser: vi.fn(async () => ({ enviado: true, motivo: null })),
  resendCompany: vi.fn(async () => ({ enviado: true, motivo: null })),
  availability: vi.fn(async () => ({ disponivel: true, motivo: null })),
}))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/auth/server', async () => {
  const errors = await vi.importActual<typeof import('@/lib/auth/errors')>('@/lib/auth/errors')
  return { ...errors, requireCompany: mocks.requireCompany, getAuthContext: mocks.getAuthContext }
})
vi.mock('@/lib/auth/terms', () => ({ assertTermsAccepted: vi.fn() }))
vi.mock('@/lib/auth/company-setup', () => ({ assertCompanySetupDone: vi.fn() }))
vi.mock('@/features/users/services/user-admin-service', () => ({ resendUserInvite: mocks.resendUser }))
vi.mock('@/features/company-users/services/company-user-service', () => ({ resendCompanyUserInvite: mocks.resendCompany }))
vi.mock('@/features/auth/services/account-invites', () => ({ inviteAvailability: mocks.availability }))

import { POST as resendGlobal } from '@/app/api/users/[id]/invite/route'
import { POST as resendCompany } from '@/app/api/[slug]/users/[id]/invite/route'
import { GET as availability } from '@/app/api/users/invite-availability/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { COMPANY_ROUTE_MARKER } from '@/lib/auth/company-route'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

const ID = 'a00000000000000000000001'
const ctx = (keys: string[]) => ({
  userId: 'u1',
  authId: 'c1',
  isAdministrator: false,
  can: (key: string) => keys.includes(key),
  canAny: (list: string[]) => list.some((key) => keys.includes(key)),
})
const post = (path: string) => new NextRequest(`http://localhost/api/${path}`, { method: 'POST' })
const onlyView = () =>
  buildCompanyContext(
    buildAuthContext(makeUser([], [vinculo(IDS.companyA)], { cargos: [makeRoleRow('so-ver', { permissoes: ['company.users.view'], escopos: [{ escopo: 'empresa', restringe: true }] })] })),
    makeCompany(),
  )!

beforeEach(() => vi.clearAllMocks())

describe('reenviar convite na Administração › Usuários', () => {
  it('com users.edit reenvia e devolve o resultado do envio', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['users.view', 'users.edit']))
    const res = await resendGlobal(post(`users/${ID}/invite`), { params: Promise.resolve({ id: ID }) })
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ enviado: true, motivo: null })
    expect(mocks.resendUser).toHaveBeenCalledWith(ID, expect.objectContaining({ userId: 'u1' }))
  })

  it('sem users.edit → 403, sem chamar o serviço', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['users.view']))
    expect((await resendGlobal(post(`users/${ID}/invite`), { params: Promise.resolve({ id: ID }) })).status).toBe(403)
    expect(mocks.resendUser).not.toHaveBeenCalled()
  })
})

describe('reenviar convite em Cadastros › Usuários da empresa', () => {
  const call = () => resendCompany(post(`acme/users/${ID}/invite`), { params: Promise.resolve({ slug: 'acme', id: ID }) })

  it('usa withCompanyRoute e reenvia com company.users.edit', async () => {
    expect((resendCompany as unknown as Record<symbol, unknown>)[COMPANY_ROUTE_MARKER]).toBe(true)
    mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
    expect((await call()).status).toBe(200)
    expect(mocks.resendCompany).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA }), ID)
  })

  it('slug inexistente ou sem acesso → a mesma 404 genérica; sem company.users.edit → 403', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await call()).status).toBe(404)
    mocks.requireCompany.mockResolvedValue(onlyView())
    expect((await call()).status).toBe(403)
    expect(mocks.resendCompany).not.toHaveBeenCalled()
  })
})

describe('disponibilidade do convite para os formulários', () => {
  it('users.edit ou users.invite_batch leem; sem nenhuma → 403', async () => {
    for (const keys of [['users.edit'], ['users.invite_batch']]) {
      mocks.getAuthContext.mockResolvedValue(ctx(keys))
      const res = await availability(new NextRequest('http://localhost/api/users/invite-availability'), { params: Promise.resolve({}) })
      expect(res.status).toBe(200)
      expect((await res.json()).data).toEqual({ disponivel: true, motivo: null })
    }
    mocks.getAuthContext.mockResolvedValue(ctx(['users.view']))
    expect((await availability(new NextRequest('http://localhost/api/users/invite-availability'), { params: Promise.resolve({}) })).status).toBe(403)
  })
})
