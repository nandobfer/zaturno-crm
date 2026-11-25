import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  getWhatsAppCosts: vi.fn(),
  getWhatsAppRealCost: vi.fn(),
  saveSpendLimit: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), logAuditAction: vi.fn(), AcaoAuditoria: {} }))
vi.mock('@/features/whatsapp/costs/cost-service', () => ({ getWhatsAppCosts: mocks.getWhatsAppCosts, getWhatsAppRealCost: mocks.getWhatsAppRealCost }))
vi.mock('@/features/whatsapp/costs/limits-service', () => ({ saveSpendLimit: mocks.saveSpendLimit }))

import { GET as COSTS } from '@/app/api/[slug]/settings/whatsapp/costs/route'
import { GET as REAL } from '@/app/api/[slug]/settings/whatsapp/costs/real/route'
import { PUT as LIMITS } from '@/app/api/[slug]/settings/whatsapp/costs/limits/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'
import { companyCtx } from '../../helpers/auth'

const NUMBER_ID = 'abababababababababababab'
const params = { params: Promise.resolve({ slug: 'acme' }) }
const url = 'http://x/api/acme/settings/whatsapp/costs'
const put = (body: unknown) => new NextRequest(`${url}/limits`, { method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const without = (...keys: string[]) => {
  const ctx = companyCtx(['admin'])
  return { ...ctx, can: (key: string) => !keys.includes(key) && ctx.can(key) }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.getWhatsAppCosts.mockResolvedValue({ estimado: { custo: 1 } })
  mocks.getWhatsAppRealCost.mockResolvedValue({ disponivel: true, custo: 1 })
  mocks.saveSpendLimit.mockResolvedValue({ acimaDoConsumo: true })
})

describe('/api/{slug}/settings/whatsapp/costs (ZC-45)', () => {
  it('GET repassa período e número validados; número vazio = todos', async () => {
    const res = await COSTS(new NextRequest(`${url}?numero=${NUMBER_ID}&from=2026-11-01T00:00:00.000Z&to=2026-11-20T00:00:00.000Z`), params)
    expect(res.status).toBe(200)
    expect(mocks.getWhatsAppCosts).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ numero: NUMBER_ID }))
    await COSTS(new NextRequest(`${url}?numero=`), params)
    expect(mocks.getWhatsAppCosts).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ numero: undefined }))
  })

  it('período invertido ou número inválido → 400 sem consultar', async () => {
    expect((await COSTS(new NextRequest(`${url}?from=2026-11-20T00:00:00.000Z&to=2026-11-01T00:00:00.000Z`), params)).status).toBe(400)
    expect((await REAL(new NextRequest(`${url}/real?numero=xyz`), params)).status).toBe(400)
    expect(mocks.getWhatsAppCosts).not.toHaveBeenCalled()
    expect(mocks.getWhatsAppRealCost).not.toHaveBeenCalled()
  })

  it('sem sessão → 401; slug inexistente ou sem acesso → 404 genérica; sem a chave de custos → 403', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(401))
    expect((await COSTS(new NextRequest(url), params)).status).toBe(401)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await REAL(new NextRequest(`${url}/real`), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValue(without('settings.whatsapp.costs.view'))
    expect((await COSTS(new NextRequest(url), params)).status).toBe(403)
    expect((await REAL(new NextRequest(`${url}/real`), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValue(without('settings.whatsapp.costs.edit'))
    expect((await LIMITS(put({ escopo: 'empresa', limite: 100, aoAtingir: 'so_avisar' }), params)).status).toBe(403)
    expect(mocks.saveSpendLimit).not.toHaveBeenCalled()
  })

  it('falha da Meta fica só no custo real (502 COST_REPORT_UNAVAILABLE)', async () => {
    mocks.getWhatsAppRealCost.mockRejectedValue(new DomainError(502, 'Não foi possível obter o custo real na Meta.', 'COST_REPORT_UNAVAILABLE'))
    const res = await REAL(new NextRequest(`${url}/real`), params)
    expect(res.status).toBe(502)
    expect((await COSTS(new NextRequest(url), params)).status).toBe(200)
  })

  it('PUT valida o corpo (número exige numeroId, 2 decimais) e repassa ao serviço', async () => {
    expect((await LIMITS(put({ escopo: 'numero', limite: 10, aoAtingir: 'so_avisar' }), params)).status).toBe(400)
    expect((await LIMITS(put({ escopo: 'empresa', limite: 10.555, aoAtingir: 'so_avisar' }), params)).status).toBe(400)
    const res = await LIMITS(put({ escopo: 'numero', numeroId: NUMBER_ID, limite: 50, aoAtingir: 'bloquear_todos' }), params)
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ acimaDoConsumo: true })
    expect(mocks.saveSpendLimit).toHaveBeenCalledWith(expect.anything(), { escopo: 'numero', numeroId: NUMBER_ID, limite: 50, aoAtingir: 'bloquear_todos' })
  })
})
