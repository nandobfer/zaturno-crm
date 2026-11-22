import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  service: {
    listCompanyUsers: vi.fn(async () => []),
    lookupCompanyUser: vi.fn(async () => ({ existe: true, nome: 'Ana', jaVinculado: false, gerenciavel: true, id: null })),
    linkExistingUser: vi.fn(async () => ({ status: 'linked', user: {} })),
    createCompanyUser: vi.fn(async () => ({})),
    updateCompanyLink: vi.fn(async () => ({})),
    unlinkCompanyUser: vi.fn(async () => ({ id: 'x', continuaComAcesso: false })),
    companyUserOptions: vi.fn(async () => ({ roles: [], branches: [], regions: [] })),
  },
  getCompany: vi.fn(async () => ({ id: 'aaaaaaaaaaaaaaaaaaaaaaaa' })),
  updateCompany: vi.fn(async () => ({ id: 'aaaaaaaaaaaaaaaaaaaaaaaa' })),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/company-users/services/company-user-service', () => mocks.service)
vi.mock('@/features/companies/services/company-service', () => ({ getCompany: mocks.getCompany, updateCompany: mocks.updateCompany }))

import * as usersRoute from '@/app/api/[slug]/users/route'
import * as lookupRoute from '@/app/api/[slug]/users/lookup/route'
import * as linksRoute from '@/app/api/[slug]/users/links/route'
import * as userRoute from '@/app/api/[slug]/users/[id]/route'
import * as companyRoute from '@/app/api/[slug]/company/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const idParams = { params: Promise.resolve({ slug: 'acme', id: 'eeeeeeeeeeeeeeeeeeeeeeee' }) }
const req = (url: string, method = 'GET', body?: unknown) =>
  new NextRequest(`http://localhost/api/acme${url}`, { method, ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) })
const OTHER_COMPANY = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const link = { cargos: ['a00000000000000000000005'], filiais: [], regionais: [] }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
})

describe('rotas de usuários da empresa (ZC-17)', () => {
  it('sem as chaves da empresa → 403 (as chaves globais da Administração não bastam)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await usersRoute.GET(req('/users'), params)).status).toBe(403)
    expect((await linksRoute.POST(req('/users/links', 'POST', { email: 'a@x.com', ...link }), params)).status).toBe(403)
    expect((await userRoute.DELETE(req('/users/x', 'DELETE'), idParams)).status).toBe(403)
    expect(mocks.service.listCompanyUsers).not.toHaveBeenCalled()
  })

  it('empresa inexistente ou sem acesso → 404 genérica', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await usersRoute.GET(req('/users'), params)).status).toBe(404)
    expect((await lookupRoute.GET(req('/users/lookup?email=a@x.com'), params)).status).toBe(404)
  })

  it('o escopo é a empresa da rota: `companyId` no corpo é ignorado', async () => {
    const res = await linksRoute.POST(req('/users/links', 'POST', { email: 'a@x.com', companyId: OTHER_COMPANY, ...link }), params)
    expect(res.status).toBe(200)
    const [ctx, input] = mocks.service.linkExistingUser.mock.calls[0] as unknown as [{ companyId: string }, Record<string, unknown>]
    expect(ctx.companyId).toBe(IDS.companyA)
    expect(input).not.toHaveProperty('companyId')
  })

  it('vincular exige ao menos um perfil; a busca valida o e-mail', async () => {
    expect((await linksRoute.POST(req('/users/links', 'POST', { email: 'a@x.com', ...link, cargos: [] }), params)).status).toBe(400)
    expect((await lookupRoute.GET(req('/users/lookup?email=nao-e-email'), params)).status).toBe(400)
    expect((await lookupRoute.GET(req('/users/lookup?email=A@X.com'), params)).status).toBe(200)
    expect(mocks.service.lookupCompanyUser).toHaveBeenCalledWith(expect.anything(), 'a@x.com')
  })

  it('remover o vínculo chama o serviço com o id da rota', async () => {
    expect((await userRoute.DELETE(req('/users/x', 'DELETE'), idParams)).status).toBe(200)
    expect(mocks.service.unlinkCompanyUser).toHaveBeenCalledWith(expect.anything(), 'eeeeeeeeeeeeeeeeeeeeeeee')
  })
})

describe('rota do cadastro da própria empresa (ZC-17)', () => {
  it('edita a empresa do slug com nome e identificador; "ativa" é descartado', async () => {
    const res = await companyRoute.PATCH(req('/company', 'PATCH', { nome: 'Acme Nova', slug: 'acme-nova', ativa: false }), params)
    expect(res.status).toBe(200)
    expect(mocks.updateCompany).toHaveBeenCalledWith(IDS.companyA, { nome: 'Acme Nova', slug: 'acme-nova' }, expect.anything())
  })

  it('sem company.data.edit → 403; sem company.data.view → 403; empresa errada → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await companyRoute.PATCH(req('/company', 'PATCH', { nome: 'X Y' }), params)).status).toBe(403)
    expect((await companyRoute.GET(req('/company'), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await companyRoute.GET(req('/company'), params)).status).toBe(404)
    expect(mocks.updateCompany).not.toHaveBeenCalled()
  })
})
