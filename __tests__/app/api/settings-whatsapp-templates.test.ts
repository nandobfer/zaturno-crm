import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ requireCompany: vi.fn(), list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), logAuditAction: vi.fn(), AcaoAuditoria: {} }))
vi.mock('@/features/whatsapp/templates/template-service', () => ({
  listCompanyTemplates: mocks.list,
  createCompanyTemplate: mocks.create,
  updateCompanyTemplate: mocks.update,
  deleteCompanyTemplate: mocks.remove,
}))

import { GET, POST } from '@/app/api/[slug]/settings/whatsapp/templates/route'
import { DELETE, PUT } from '@/app/api/[slug]/settings/whatsapp/templates/[templateId]/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const itemParams = { params: Promise.resolve({ slug: 'acme', templateId: '50' }) }
const FORM = { name: 'promo_safra', category: 'MARKETING', body: 'Olá, veja a oferta.' }
const json = (method: string, body: unknown) => new NextRequest('http://x/api/acme/settings/whatsapp/templates', { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.list.mockResolvedValue({ registrationId: 'n1', isGlobalWaba: false, templates: [], lastSyncedAt: null, syncError: null })
  mocks.create.mockResolvedValue({ templateId: '50' })
  mocks.update.mockResolvedValue({ templateId: '50' })
  mocks.remove.mockResolvedValue({ templateId: '50' })
})

describe('/api/{slug}/settings/whatsapp/templates', () => {
  it('slug inexistente ou sem acesso → 404 sem tocar nos templates', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await GET(new NextRequest('http://x'), params)).status).toBe(404)
    expect((await POST(json('POST', FORM), params)).status).toBe(404)
    expect((await DELETE(new NextRequest('http://x', { method: 'DELETE' }), itemParams)).status).toBe(404)
    expect(mocks.list).not.toHaveBeenCalled()
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('ver com settings.whatsapp.view (refresh=true repassado); criar/editar/excluir exigem settings.whatsapp.templates', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    expect((await GET(new NextRequest('http://x?refresh=true'), params)).status).toBe(200)
    expect(mocks.list).toHaveBeenCalledWith(expect.anything(), true, null)
    // ZC-37: ?numero= escolhe o número cujos templates são listados.
    await GET(new NextRequest('http://x?numero=abababababababababababab'), params)
    expect(mocks.list).toHaveBeenLastCalledWith(expect.anything(), false, 'abababababababababababab')
    expect((await POST(json('POST', FORM), params)).status).toBe(403)
    expect((await PUT(json('PUT', FORM), itemParams)).status).toBe(403)
    expect((await DELETE(new NextRequest('http://x', { method: 'DELETE' }), itemParams)).status).toBe(403)
    mocks.requireCompany.mockResolvedValue(companyCtx([]))
    expect((await GET(new NextRequest('http://x'), params)).status).toBe(403)
  })

  it('criar valida com o mesmo schema do formulário (400) e responde 201', async () => {
    expect((await POST(json('POST', { ...FORM, name: 'Nome Inválido' }), params)).status).toBe(400)
    expect(mocks.create).not.toHaveBeenCalled()
    const res = await POST(json('POST', FORM), params)
    expect(res.status).toBe(201)
    expect((await PUT(json('PUT', FORM), itemParams)).status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith(expect.anything(), '50', expect.objectContaining({ name: 'promo_safra' }), null)
  })
})
