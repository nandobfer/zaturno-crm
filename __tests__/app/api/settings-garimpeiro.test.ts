import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  getSettings: vi.fn(),
  toggle: vi.fn(),
  disqualify: vi.fn(),
  runs: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), logAuditAction: vi.fn(), AcaoAuditoria: {} }))
vi.mock('@/features/garimpeiro/services/settings-service', () => ({ getGarimpeiroSettings: mocks.getSettings, saveGarimpeiroSettings: vi.fn(), toggleGarimpeiro: mocks.toggle }))
vi.mock('@/features/garimpeiro/services/disqualify-service', async () => ({ ...(await vi.importActual<object>('@/features/garimpeiro/services/disqualify-service')), disqualifyLead: mocks.disqualify }))
vi.mock('@/features/garimpeiro/services/run-service', () => ({ listCompanyRuns: mocks.runs }))

import { GET as SETTINGS } from '@/app/api/[slug]/settings/garimpeiro/route'
import { POST as TOGGLE } from '@/app/api/[slug]/settings/garimpeiro/toggle/route'
import { GET as RUNS } from '@/app/api/[slug]/settings/garimpeiro/runs/route'
import { POST as DISQUALIFY } from '@/app/api/[slug]/leads/[id]/disqualify/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const LEAD = '0000000000000000000000a1'
const params = { params: Promise.resolve({ slug: 'acme' }) }
const leadParams = { params: Promise.resolve({ slug: 'acme', id: LEAD }) }
const url = 'http://x/api/acme/settings/garimpeiro'
const post = (path: string, body: unknown) => new NextRequest(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const without = (...keys: string[]) => {
  const ctx = companyCtx(['admin'])
  return { ...ctx, can: (key: string) => !keys.includes(key) && ctx.can(key) }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.getSettings.mockResolvedValue({ ativo: false })
  mocks.toggle.mockResolvedValue({ ativo: true })
  mocks.runs.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 })
  mocks.disqualify.mockResolvedValue({ lead: { id: LEAD }, acao: 'perdido', aviso: null })
})

describe('/api/{slug}/settings/garimpeiro (ZC-50)', () => {
  it('lê, liga e lista execuções da empresa resolvida pelo slug', async () => {
    expect((await SETTINGS(new NextRequest(url), params)).status).toBe(200)
    expect((await TOGGLE(post(`${url}/toggle`, { ativo: true }), params)).status).toBe(200)
    expect(mocks.toggle).toHaveBeenCalledWith(expect.objectContaining({ companyId: expect.any(String) }), { ativo: true })
    const res = await RUNS(new NextRequest(`${url}/runs?page=2&status=recusada`), params)
    expect(res.status).toBe(200)
    expect(mocks.runs).toHaveBeenCalledWith(expect.objectContaining({ companyId: expect.any(String) }), expect.objectContaining({ page: 2, status: 'recusada' }))
  })

  it('sem sessão → 401; slug inexistente ou sem acesso → 404 genérica; sem a permissão → 403', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(401))
    expect((await SETTINGS(new NextRequest(url), params)).status).toBe(401)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await SETTINGS(new NextRequest(url), params)).status).toBe(404)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await DISQUALIFY(post(`http://x/api/acme/leads/${LEAD}/disqualify`, { motivoId: 'r0r0r0r0r0r0r0r0r0r0r0r0'.replace(/r/g, 'a') }), leadParams)).status).toBe(404)
    mocks.requireCompany.mockResolvedValue(without('garimpeiro.view', 'garimpeiro.configure'))
    expect((await SETTINGS(new NextRequest(url), params)).status).toBe(403)
    expect((await TOGGLE(post(`${url}/toggle`, { ativo: true }), params)).status).toBe(403)
    expect(mocks.getSettings).not.toHaveBeenCalled()
    expect(mocks.toggle).not.toHaveBeenCalled()
  })

  it('desqualificar valida o corpo (motivo existente ou texto) antes do serviço', async () => {
    expect((await DISQUALIFY(post(`http://x/api/acme/leads/${LEAD}/disqualify`, { texto: 'x' }), leadParams)).status).toBe(400)
    expect(mocks.disqualify).not.toHaveBeenCalled()
    const res = await DISQUALIFY(post(`http://x/api/acme/leads/${LEAD}/disqualify`, { texto: 'Rede de franquias' }), leadParams)
    expect(res.status).toBe(200)
    expect(mocks.disqualify).toHaveBeenCalledWith(expect.anything(), LEAD, { texto: 'Rede de franquias' })
  })
})
