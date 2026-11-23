import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  service: {
    listCompanyRoles: vi.fn(async () => ({ roles: [], total: 0 })),
    createCompanyRole: vi.fn(async () => ({})),
    getCompanyRole: vi.fn(async () => ({})),
    updateCompanyRole: vi.fn(async () => ({})),
    deleteCompanyRole: vi.fn(async () => ({ id: 'x' })),
    reorderCompanyRoles: vi.fn(async () => ({ alterados: 2 })),
    restoreCompanyRole: vi.fn(async () => ({})),
  },
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/company-roles/services/company-role-service', () => mocks.service)

import * as rolesRoute from '@/app/api/[slug]/roles/route'
import * as roleRoute from '@/app/api/[slug]/roles/[id]/route'
import * as reorderRoute from '@/app/api/[slug]/roles/reorder/route'
import * as restoreRoute from '@/app/api/[slug]/roles/[id]/restore/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const ID = 'eeeeeeeeeeeeeeeeeeeeeeee'
const idParams = { params: Promise.resolve({ slug: 'acme', id: ID }) }
const req = (url: string, method = 'GET', body?: unknown) =>
  new NextRequest(`http://localhost/api/acme${url}`, { method, ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) })

/** Gerente só com a chave de ver os perfis da empresa. */
const viewerCtx = () => {
  const role = makeRoleRow('gerente', { permissoes: [...getBootstrapRolePermissions('gerente'), 'company.roles.view'] })
  return buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [role] })), makeCompany())!
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
})

describe('rotas dos perfis da empresa (ZC-26)', () => {
  it('empresa inexistente ou sem acesso → 404 genérica', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await rolesRoute.GET(req('/roles'), params)).status).toBe(404)
    expect((await roleRoute.GET(req(`/roles/${ID}`), idParams)).status).toBe(404)
    expect(mocks.service.listCompanyRoles).not.toHaveBeenCalled()
  })

  it('sem as chaves da empresa → 403 (as globais `roles.*` não bastam)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await rolesRoute.GET(req('/roles'), params)).status).toBe(403)
  })

  it('só com `company.roles.view` lê, mas não cria, edita, exclui, reordena nem restaura', async () => {
    mocks.requireCompany.mockResolvedValue(viewerCtx())
    expect((await rolesRoute.GET(req('/roles?search=ven&ativo=true'), params)).status).toBe(200)
    expect(mocks.service.listCompanyRoles).toHaveBeenCalledWith(expect.anything(), { search: 'ven', ativo: true })
    expect((await rolesRoute.POST(req('/roles', 'POST', { nome: 'X' }), params)).status).toBe(403)
    expect((await roleRoute.PATCH(req(`/roles/${ID}`, 'PATCH', { nome: 'X' }), idParams)).status).toBe(403)
    expect((await roleRoute.DELETE(req(`/roles/${ID}`, 'DELETE'), idParams)).status).toBe(403)
    expect((await reorderRoute.PUT(req('/roles/reorder', 'PUT', { ordem: [ID, IDS.branch1] }), params)).status).toBe(403)
    expect((await restoreRoute.POST(req(`/roles/${ID}/restore`, 'POST'), idParams)).status).toBe(403)
  })

  it('o perfil do dono pela rota da empresa → 403 OWNER_ROLE_READ_ONLY (erro de domínio vira resposta)', async () => {
    mocks.service.updateCompanyRole.mockRejectedValueOnce(new DomainError(403, 'O perfil do dono da empresa é só para leitura', 'OWNER_ROLE_READ_ONLY'))
    const res = await roleRoute.PATCH(req(`/roles/${ID}`, 'PATCH', { nome: 'X' }), idParams)
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'OWNER_ROLE_READ_ONLY' })
  })

  it('reordenar valida o corpo e chama o serviço com a empresa da rota', async () => {
    expect((await reorderRoute.PUT(req('/roles/reorder', 'PUT', { ordem: [ID] }), params)).status).toBe(400)
    expect((await reorderRoute.PUT(req('/roles/reorder', 'PUT', { ordem: [ID, IDS.branch1] }), params)).status).toBe(200)
    const [ctx, ordem] = mocks.service.reorderCompanyRoles.mock.calls[0] as unknown as [{ companyId: string }, string[]]
    expect(ctx.companyId).toBe(IDS.companyA)
    expect(ordem).toEqual([ID, IDS.branch1])
  })
})
