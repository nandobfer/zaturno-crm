import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  getCompany: vi.fn(),
  updateCompany: vi.fn(),
  uploadLogo: vi.fn(),
  removeCover: vi.fn(),
  uploadCover: vi.fn(),
  coverFocus: vi.fn(),
  createRegion: vi.fn(),
  listBranches: vi.fn(),
  createBranch: vi.fn(),
  updateBranch: vi.fn(),
  listRegions: vi.fn(),
  updateRegion: vi.fn(),
  validateImport: vi.fn(),
  importBranches: vi.fn(),
  usage: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/auth/server', async () => {
  const errors = await vi.importActual<typeof import('@/lib/auth/errors')>('@/lib/auth/errors')
  return { ...errors, requireCompany: mocks.requireCompany }
})
vi.mock('@/features/companies/services/company-service', () => ({
  getCompany: mocks.getCompany,
  updateCompany: mocks.updateCompany,
  uploadCompanyLogo: mocks.uploadLogo,
  uploadCompanyCover: mocks.uploadCover,
  updateCompanyCoverFocus: mocks.coverFocus,
  removeCompanyCover: mocks.removeCover,
}))
vi.mock('@/features/companies/services/branch-service', () => ({ listBranches: mocks.listBranches, createBranch: mocks.createBranch, updateBranch: mocks.updateBranch }))
vi.mock('@/features/companies/services/region-service', () => ({ listRegions: mocks.listRegions, createRegion: mocks.createRegion, updateRegion: mocks.updateRegion }))
vi.mock('@/features/companies/services/branch-import', () => ({ validateBranchImport: mocks.validateImport, importBranches: mocks.importBranches, branchImportTemplate: () => new Uint8Array([1]) }))
vi.mock('@/features/company-plan/services/plan-limits', () => ({ getTotalFeatureUsage: mocks.usage }))

import { GET as companyGet, PATCH as companyPatch } from '@/app/api/[slug]/company/route'
import { POST as logoPost } from '@/app/api/[slug]/company/logo/route'
import { DELETE as coverDelete, PATCH as coverPatch, POST as coverPost } from '@/app/api/[slug]/company/cover/route'
import { GET as branchesGet, POST as branchesPost } from '@/app/api/[slug]/company/branches/route'
import { PATCH as branchPatch } from '@/app/api/[slug]/company/branches/[branchId]/route'
import { GET as regionsGet, POST as regionsPost } from '@/app/api/[slug]/company/regions/route'
import { PATCH as regionPatch } from '@/app/api/[slug]/company/regions/[regionId]/route'
import { POST as importValidate } from '@/app/api/[slug]/company/branches/import/validate/route'
import { POST as importPost } from '@/app/api/[slug]/company/branches/import/route'
import { GET as templateGet } from '@/app/api/[slug]/company/branches/import/template/route'
import { GET as usageGet } from '@/app/api/[slug]/company/branches/usage/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

/** Contexto da empresa A com um perfil que tem só as chaves dadas. */
function ctxWith(keys: string[]) {
  const role = makeRoleRow('perfil-teste', { permissoes: keys })
  return buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA)], { cargos: [role] })), makeCompany())!
}

const params = <P extends Record<string, string>>(extra?: P) => ({ params: Promise.resolve({ slug: 'acme', ...extra }) })
const json = (method: string, body: unknown) => new NextRequest('http://x/api/acme/company', { method, body: JSON.stringify(body) })
const get = () => new NextRequest('http://x/api/acme/company')
const ROWS = { rows: [{ codigo: 'F1' }] }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getCompany.mockResolvedValue({ id: IDS.companyA, slug: 'acme' })
  mocks.updateCompany.mockImplementation(async (id: string, input: object) => ({ id, ...input }))
  mocks.listBranches.mockResolvedValue([])
  mocks.listRegions.mockResolvedValue([])
  mocks.usage.mockResolvedValue({ item: { feature: 'filiais', usado: 1, limite: 3 }, limiares: { alerta: 80, critico: 95 } })
})

describe('Cadastros › Empresa: /api/{slug}/company/** (ZC-17)', () => {
  it('slug inexistente ou sem acesso → a mesma 404 genérica, sem tocar nos serviços', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await companyGet(get(), params())).status).toBe(404)
    expect((await branchesGet(get(), params())).status).toBe(404)
    expect((await usageGet(get(), params())).status).toBe(404)
    expect(mocks.getCompany).not.toHaveBeenCalled()
    expect(mocks.listBranches).not.toHaveBeenCalled()
  })

  it('PATCH aceita o tema e descarta "Empresa ativa" e o companyId do corpo; a empresa é a do slug', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith(['company.data.view', 'company.data.edit']))
    const res = await companyPatch(json('PATCH', { corPrimaria: '#112233', menu: 'marca', ativa: false, companyId: IDS.companyB }), params())
    expect(res.status).toBe(200)
    const [id, input] = mocks.updateCompany.mock.calls[0]
    expect(id).toBe(IDS.companyA)
    expect(input).toEqual({ corPrimaria: '#112233', menu: 'marca' })
  })

  it('PATCH com ícone do lucide ou apelido antigo grava (ZC-22); ícone inexistente → 400 sem gravar', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith(['company.data.view', 'company.data.edit']))
    expect((await companyPatch(json('PATCH', { icone: 'rocket' }), params())).status).toBe(200)
    expect((await companyPatch(json('PATCH', { icone: 'trator' }), params())).status).toBe(200)
    expect(mocks.updateCompany.mock.calls.map(([, input]) => input)).toEqual([{ icone: 'rocket' }, { icone: 'trator' }])
    mocks.updateCompany.mockClear()
    const res = await companyPatch(json('PATCH', { icone: 'foguete' }), params())
    expect(res.status).toBe(400)
    expect(JSON.stringify(await res.json())).toContain('Ícone inválido')
    expect(mocks.updateCompany).not.toHaveBeenCalled()
  })

  it('sem company.data.edit: PATCH, logo e capa → 403', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith(['company.data.view']))
    expect((await companyPatch(json('PATCH', { nome: 'Nova' }), params())).status).toBe(403)
    expect((await logoPost(new NextRequest('http://x', { method: 'POST' }), params())).status).toBe(403)
    expect((await coverDelete(new NextRequest('http://x', { method: 'DELETE' }), params())).status).toBe(403)
    expect(mocks.updateCompany).not.toHaveBeenCalled()
    expect(mocks.removeCover).not.toHaveBeenCalled()
  })

  it('com company.data.edit, a capa é removida da empresa da rota', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith(['company.data.view', 'company.data.edit']))
    mocks.removeCover.mockResolvedValue({ id: IDS.companyA })
    expect((await coverDelete(new NextRequest('http://x', { method: 'DELETE' }), params())).status).toBe(200)
    expect(mocks.removeCover.mock.calls[0][0]).toBe(IDS.companyA)
  })

  it('quem só edita filiais lê a lista e o uso, mas não o cadastro da empresa', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith(['company.branches.edit']))
    expect((await branchesGet(get(), params())).status).toBe(200)
    expect((await regionsGet(get(), params())).status).toBe(200)
    expect((await usageGet(get(), params())).status).toBe(200)
    expect(mocks.listBranches).toHaveBeenCalledWith(IDS.companyA)
    expect(mocks.usage).toHaveBeenCalledWith(IDS.companyA, 'filiais')
    expect((await companyGet(get(), params())).status).toBe(403)
  })

  it('as chaves globais (companies.*, branches.*) não abrem as rotas da empresa', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith(['companies.view', 'companies.edit', 'branches.edit', 'branches.import']))
    expect((await branchesGet(get(), params())).status).toBe(403)
    expect((await branchesPost(json('POST', {}), params())).status).toBe(403)
    expect((await importPost(json('POST', ROWS), params())).status).toBe(403)
  })

  it('só ver o cadastro: lista sim, criar/editar filial e regional → 403', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith(['company.data.view']))
    expect((await branchesGet(get(), params())).status).toBe(200)
    expect((await branchPatch(json('PATCH', { nome: 'Centro' }), params({ branchId: IDS.branch1 }))).status).toBe(403)
    expect((await regionPatch(json('PATCH', { nome: 'Sul' }), params({ regionId: IDS.branch2 }))).status).toBe(403)
    expect(mocks.updateBranch).not.toHaveBeenCalled()
  })

  it('filial de outra empresa → 404; reativar no teto do plano → 409 PLAN_LIMIT_REACHED', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith(['company.branches.edit']))
    mocks.updateBranch.mockRejectedValueOnce(new DomainError(404, 'Filial não encontrada'))
    const notFound = await branchPatch(json('PATCH', { nome: 'Centro' }), params({ branchId: IDS.branch2 }))
    expect(notFound.status).toBe(404)
    expect(mocks.updateBranch.mock.calls[0][0]).toBe(IDS.companyA)
    mocks.updateBranch.mockRejectedValueOnce(new DomainError(409, 'Limite de filiais atingido', 'PLAN_LIMIT_REACHED'))
    const limit = await branchPatch(json('PATCH', { ativa: true }), params({ branchId: IDS.branch1 }))
    expect(limit.status).toBe(409)
    expect((await limit.json()).code).toBe('PLAN_LIMIT_REACHED')
  })

  it('importar filiais exige company.branches.import (modelo, prévia e gravação) e grava na empresa da rota', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith(['company.branches.edit']))
    expect((await templateGet(get(), params())).status).toBe(403)
    expect((await importValidate(json('POST', ROWS), params())).status).toBe(403)
    mocks.requireCompany.mockResolvedValue(ctxWith(['company.branches.import']))
    mocks.validateImport.mockResolvedValue({ linhas: [] })
    mocks.importBranches.mockResolvedValue({ criadas: 1 })
    expect((await templateGet(get(), params())).status).toBe(200)
    expect((await importValidate(json('POST', ROWS), params())).status).toBe(200)
    expect((await importPost(json('POST', ROWS), params())).status).toBe(200)
    expect(mocks.importBranches.mock.calls[0][0]).toBe(IDS.companyA)
  })

  it('logo e capa: com company.data.edit gravam na empresa da rota; sem, POST e PATCH da capa → 403', async () => {
    const upload = () => {
      const form = new FormData()
      form.append('file', new File(['x'], 'capa.png', { type: 'image/png' }))
      form.append('focoX', '40')
      form.append('focoY', '60')
      return new NextRequest('http://x', { method: 'POST', body: form })
    }
    mocks.requireCompany.mockResolvedValue(ctxWith(['company.data.view']))
    expect((await coverPost(upload(), params())).status).toBe(403)
    expect((await coverPatch(json('PATCH', { focoX: 10, focoY: 20 }), params())).status).toBe(403)
    expect(mocks.uploadCover).not.toHaveBeenCalled()
    expect(mocks.coverFocus).not.toHaveBeenCalled()

    mocks.requireCompany.mockResolvedValue(ctxWith(['company.data.view', 'company.data.edit']))
    mocks.uploadLogo.mockResolvedValue({ id: IDS.companyA })
    mocks.uploadCover.mockResolvedValue({ id: IDS.companyA })
    mocks.coverFocus.mockResolvedValue({ id: IDS.companyA })
    expect((await logoPost(upload(), params())).status).toBe(200)
    expect(mocks.uploadLogo.mock.calls[0][0]).toBe(IDS.companyA)
    expect((await coverPost(upload(), params())).status).toBe(200)
    expect(mocks.uploadCover.mock.calls[0][0]).toBe(IDS.companyA)
    expect(mocks.uploadCover.mock.calls[0][2]).toEqual({ focoX: 40, focoY: 60 })
    expect((await coverPatch(json('PATCH', { focoX: 10, focoY: 20 }), params())).status).toBe(200)
    expect(mocks.coverFocus.mock.calls[0].slice(0, 2)).toEqual([IDS.companyA, { focoX: 10, focoY: 20 }])
  })

  it('criar filial e regional com company.branches.edit grava na empresa da rota (companyId do corpo ignorado)', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith(['company.branches.edit']))
    mocks.createBranch.mockResolvedValue({ id: IDS.branch1 })
    mocks.createRegion.mockResolvedValue({ id: IDS.branch2 })
    const branch = { codigo: 'f1', nome: 'Centro', cidade: 'Goiânia', uf: 'GO', regionalId: null, ativa: true, companyId: IDS.companyB }
    expect((await branchesPost(json('POST', branch), params())).status).toBe(201)
    expect(mocks.createBranch.mock.calls[0][0]).toBe(IDS.companyA)
    expect(mocks.createBranch.mock.calls[0][1]).not.toHaveProperty('companyId')
    expect((await regionsPost(json('POST', { codigo: 'r1', nome: 'Sul', ativa: true, companyId: IDS.companyB }), params())).status).toBe(201)
    expect(mocks.createRegion.mock.calls[0][0]).toBe(IDS.companyA)
  })

  it('sem company.branches.edit, criar filial e regional → 403', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith(['company.data.view', 'company.data.edit', 'company.branches.import']))
    expect((await branchesPost(json('POST', {}), params())).status).toBe(403)
    expect((await regionsPost(json('POST', {}), params())).status).toBe(403)
    expect(mocks.createBranch).not.toHaveBeenCalled()
    expect(mocks.createRegion).not.toHaveBeenCalled()
  })
})
