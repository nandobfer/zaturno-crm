import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  service: vi.fn(async () => ({ ok: true })),
}))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/auth/server', async () => {
  const errors = await vi.importActual<typeof import('@/lib/auth/errors')>('@/lib/auth/errors')
  return { ...errors, requireCompany: mocks.requireCompany, getAuthContext: vi.fn() }
})
vi.mock('@/features/billing/services/billing-state', () => ({ getBillingState: mocks.service }))
vi.mock('@/features/billing/services/billing-data', () => ({ getBillingData: mocks.service, saveBillingData: mocks.service }))
vi.mock('@/features/billing/services/checkout-service', () => ({ startPlanCheckout: mocks.service, startSeatsCheckout: mocks.service, getCheckoutReturn: mocks.service }))
vi.mock('@/features/billing/services/subscription-service', () => ({
  changeSubscriptionPlan: mocks.service,
  scheduleSubscriptionCancel: mocks.service,
  undoSubscriptionCancel: mocks.service,
  scheduleSeatsCancel: mocks.service,
  undoSeatsCancel: mocks.service,
  createPortalLink: mocks.service,
}))
vi.mock('@/features/billing/server/request-origin', () => ({ publicBaseOf: () => 'https://crm.test' }))

import * as billing from '@/app/api/[slug]/plan/billing/route'
import * as checkout from '@/app/api/[slug]/plan/checkout/route'
import * as checkoutReturn from '@/app/api/[slug]/plan/checkout/[intencaoId]/route'
import * as seats from '@/app/api/[slug]/plan/seats/route'
import * as seatsCancel from '@/app/api/[slug]/plan/seats/[id]/cancel/route'
import * as subscription from '@/app/api/[slug]/plan/subscription/route'
import * as change from '@/app/api/[slug]/plan/subscription/change/route'
import * as cancel from '@/app/api/[slug]/plan/subscription/cancel/route'
import * as portal from '@/app/api/[slug]/plan/portal/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { COMPANY_ROUTE_MARKER } from '@/lib/auth/company-route'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>

const BODIES: Record<string, unknown> = {
  billing: { razaoSocial: 'Acme Ltda', cnpj: '11.222.333/0001-81', email: 'f@acme.com', celular: '(11) 98765-4321' },
  checkout: { planoId: 'terra', ciclo: 'mensal' },
  seats: { quantidade: 2 },
  change: { planoId: 'sol' },
  portal: { assinaturaId: 'a00000000000000000000001' },
}

/** [nome, handler, método, permissão exigida, corpo] */
const ROUTES: Array<[string, Handler, string, 'view' | 'manage', unknown]> = [
  ['subscription GET', subscription.GET as Handler, 'GET', 'view', undefined],
  ['billing GET', billing.GET as Handler, 'GET', 'view', undefined],
  ['checkout/[intencaoId] GET', checkoutReturn.GET as Handler, 'GET', 'view', undefined],
  ['billing PUT', billing.PUT as Handler, 'PUT', 'manage', BODIES.billing],
  ['checkout POST', checkout.POST as Handler, 'POST', 'manage', BODIES.checkout],
  ['seats POST', seats.POST as Handler, 'POST', 'manage', BODIES.seats],
  ['seats/[id]/cancel POST', seatsCancel.POST as Handler, 'POST', 'manage', undefined],
  ['seats/[id]/cancel DELETE', seatsCancel.DELETE as Handler, 'DELETE', 'manage', undefined],
  ['subscription/change POST', change.POST as Handler, 'POST', 'manage', BODIES.change],
  ['subscription/cancel POST', cancel.POST as Handler, 'POST', 'manage', undefined],
  ['subscription/cancel DELETE', cancel.DELETE as Handler, 'DELETE', 'manage', undefined],
  ['portal POST', portal.POST as Handler, 'POST', 'manage', BODIES.portal],
]

const call = (handler: Handler, method: string, body: unknown) =>
  handler(new NextRequest('http://x/api/acme/plan/x', { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), {
    params: Promise.resolve({ slug: 'acme', id: 'a00000000000000000000001', intencaoId: 'a00000000000000000000001' }),
  })

const onlyView = () => buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA)], { cargos: [makeRoleRow('so-ver', { permissoes: ['company_plan.view'], escopos: [{ escopo: 'empresa', restringe: true }] })] })), makeCompany())!
const noPlan = (criadaPor: string | null) => buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA)], { cargos: [makeRoleRow('sem-plano', { permissoes: ['clients.view'], escopos: [{ escopo: 'empresa', restringe: true }] })] })), makeCompany(IDS.companyA, { criadaPor }))!

beforeEach(() => {
  vi.clearAllMocks()
  mocks.service.mockResolvedValue({ ok: true })
})

describe('rotas da cobrança em /api/{slug}/plan/* (ZC-23)', () => {
  it('todas usam withCompanyRoute (a guarda que varre as rotas da empresa)', () => {
    for (const [name, handler] of ROUTES) expect((handler as unknown as Record<symbol, unknown>)[COMPANY_ROUTE_MARKER], name).toBe(true)
  })

  it('slug inexistente ou sem acesso → a mesma 404 genérica, sem chamar o serviço', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    for (const [name, handler, method, , body] of ROUTES) expect((await call(handler, method, body)).status, name).toBe(404)
    expect(mocks.service).not.toHaveBeenCalled()
  })

  it('leitura exige company_plan.view; mutações exigem company_plan.manage (403)', async () => {
    mocks.requireCompany.mockResolvedValue(noPlan(null))
    for (const [name, handler, method, , body] of ROUTES) expect((await call(handler, method, body)).status, name).toBe(403)
    mocks.requireCompany.mockResolvedValue(onlyView())
    for (const [name, handler, method, perm, body] of ROUTES) expect((await call(handler, method, body)).status, name).toBe(perm === 'view' ? 200 : 403)
  })

  it('D24: quem criou a empresa no autocadastro passa em todas, mesmo sem a permissão no perfil', async () => {
    mocks.requireCompany.mockResolvedValue(noPlan(IDS.user))
    for (const [name, handler, method, , body] of ROUTES) expect((await call(handler, method, body)).status, name).toBeLessThan(300)
  })

  it('corpo inválido → 400 com as mensagens em pt-BR (CNPJ, quantidade)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
    const bad = await call(billing.PUT as Handler, 'PUT', { ...(BODIES.billing as object), cnpj: '11.111.111/1111-11' })
    expect(bad.status).toBe(400)
    expect(JSON.stringify(await bad.json())).toContain('CNPJ inválido')
    expect((await call(seats.POST as Handler, 'POST', { quantidade: 0 })).status).toBe(400)
    expect(mocks.service).not.toHaveBeenCalled()
  })
})
