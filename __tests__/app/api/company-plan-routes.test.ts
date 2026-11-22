import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  getAuthContext: vi.fn(),
  overview: vi.fn(),
  catalog: vi.fn(),
  admin: vi.fn(),
  setPlan: vi.fn(),
  exists: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/auth/server', async () => {
  const errors = await vi.importActual<typeof import('@/lib/auth/errors')>('@/lib/auth/errors')
  return { ...errors, requireCompany: mocks.requireCompany, getAuthContext: mocks.getAuthContext }
})
vi.mock('@/features/company-plan/services/plan-limits', () => ({ getCompanyPlanOverview: mocks.overview }))
vi.mock('@/features/company-plan/services/company-plan-service', () => ({ getCompanyPlanCatalog: mocks.catalog, getCompanyPlanAdmin: mocks.admin, setCompanyPlan: mocks.setPlan }))
vi.mock('@/features/company-plan/services/company-plan-admin', async () => {
  const { DomainError } = await vi.importActual<typeof import('@/lib/auth/company-route')>('@/lib/auth/company-route')
  return { assertCompanyExists: async (id: string) => { if (!mocks.exists(id)) throw new DomainError(404, 'Empresa não encontrada') } }
})

import { GET as overviewRoute } from '@/app/api/[slug]/plan/route'
import { GET as catalogRoute } from '@/app/api/[slug]/plan/plans/route'
import { GET as adminGet, PATCH as adminPatch } from '@/app/api/companies/[id]/plan/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = (slug = 'acme') => ({ params: Promise.resolve({ slug }) })
const idParams = (id = IDS.companyA) => ({ params: Promise.resolve({ id }) })
const adminCtx = (keys: string[]) => ({ userId: 'u1', authId: 'u1', can: (k: string) => keys.includes(k), canAny: (list: string[]) => list.some((k) => keys.includes(k)), isAdministrator: false })
const patch = (body: unknown) => new NextRequest('http://x/api/companies/x/plan', { method: 'PATCH', body: JSON.stringify(body) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.overview.mockResolvedValue({ plano: { id: 'lua' }, uso: [] })
  mocks.catalog.mockResolvedValue({ planos: [], atualId: 'lua' })
  mocks.admin.mockResolvedValue({ escolhidoId: null })
  mocks.setPlan.mockResolvedValue({ escolhidoId: 'terra', cobranca: 'anual' })
  mocks.exists.mockReturnValue(true)
})

describe('Meu plano: /api/{slug}/plan (ZC-12)', () => {
  it('slug inexistente ou sem acesso → a mesma 404 genérica', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    const res = await overviewRoute(new NextRequest('http://x/api/nao-existe/plan'), params('nao-existe'))
    expect(res.status).toBe(404)
    expect(mocks.overview).not.toHaveBeenCalled()
  })

  it('sem "Ver plano e consumo" → 403; com a permissão (Admin e Diretoria) → o plano da empresa da rota', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await overviewRoute(new NextRequest('http://x/api/acme/plan'), params())).status).toBe(403)
    expect((await catalogRoute(new NextRequest('http://x/api/acme/plan/plans'), params())).status).toBe(403)
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    const res = await overviewRoute(new NextRequest('http://x/api/acme/plan'), params())
    expect(res.status).toBe(200)
    expect(mocks.overview).toHaveBeenCalledWith(IDS.companyA)
    expect((await catalogRoute(new NextRequest('http://x/api/acme/plan/plans'), params())).status).toBe(200)
    expect(mocks.catalog).toHaveBeenCalledWith(IDS.companyA)
  })
})

describe('plano da empresa na administração: /api/companies/{id}/plan (ZC-12)', () => {
  it('ver exige companies.view; trocar exige a folha própria companies.plan (companies.edit não basta)', async () => {
    mocks.getAuthContext.mockResolvedValue(adminCtx(['companies.view', 'companies.edit']))
    expect((await adminGet(new NextRequest('http://x'), idParams())).status).toBe(200)
    expect((await adminPatch(patch({ planoId: 'terra', cobranca: 'anual' }), idParams())).status).toBe(403)
    expect(mocks.setPlan).not.toHaveBeenCalled()
    mocks.getAuthContext.mockResolvedValue(adminCtx(['companies.view', 'companies.plan']))
    const res = await adminPatch(patch({ planoId: 'terra', cobranca: 'anual' }), idParams())
    expect(res.status).toBe(200)
    expect(mocks.setPlan).toHaveBeenCalledWith(IDS.companyA, { planoId: 'terra', cobranca: 'anual' }, { userId: 'u1', authId: 'u1' })
  })

  it('"Plano padrão" é sempre mensal; empresa inexistente → 404; corpo inválido → 400', async () => {
    mocks.getAuthContext.mockResolvedValue(adminCtx(['companies.view', 'companies.plan']))
    await adminPatch(patch({ planoId: null, cobranca: 'anual' }), idParams())
    expect(mocks.setPlan).toHaveBeenLastCalledWith(IDS.companyA, { planoId: null, cobranca: 'mensal' }, expect.anything())
    mocks.exists.mockReturnValue(false)
    expect((await adminPatch(patch({ planoId: 'terra', cobranca: 'anual' }), idParams())).status).toBe(404)
    mocks.exists.mockReturnValue(true)
    expect((await adminPatch(patch({ planoId: 'terra', cobranca: 'semanal' }), idParams())).status).toBe(400)
  })
})
