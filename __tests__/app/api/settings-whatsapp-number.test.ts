import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  getCompanyNumber: vi.fn(),
  saveCompanyNumber: vi.fn(),
  removeCompanyNumber: vi.fn(),
  saveReadReceiptSettings: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), logAuditAction: vi.fn(), AcaoAuditoria: {} }))
vi.mock('@/features/whatsapp/numbers/number-service', () => ({
  getCompanyNumber: mocks.getCompanyNumber,
  saveCompanyNumber: mocks.saveCompanyNumber,
  removeCompanyNumber: mocks.removeCompanyNumber,
  saveReadReceiptSettings: mocks.saveReadReceiptSettings,
}))

import { DELETE, GET, PUT } from '@/app/api/[slug]/settings/whatsapp/number/route'
import { PUT as PUT_READ_RECEIPT } from '@/app/api/[slug]/settings/whatsapp/read-receipt/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { fieldDomainError } from '@/lib/auth/company-route'
import { companyCtx } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const url = 'http://x/api/acme/settings/whatsapp/number'
const json = (method: string, body: unknown, target = url) => new NextRequest(target, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const FORM = { wabaId: '111', phoneNumberId: '222', appId: '333', accessToken: 'tok', appSecret: 'sec' }
const DTO = { id: 'n1', wabaId: '111', phoneNumberId: '222', appId: '333', accessTokenConfigurado: true, appSecretConfigurado: true }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.getCompanyNumber.mockResolvedValue(DTO)
  mocks.saveCompanyNumber.mockResolvedValue(DTO)
  mocks.saveReadReceiptSettings.mockResolvedValue(DTO)
})

describe('/api/{slug}/settings/whatsapp/number', () => {
  it('GET devolve o número sem segredos', async () => {
    const res = await GET(new NextRequest(url), params)
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ number: DTO })
  })

  it('PUT valida o corpo com o schema e aplica os padrões', async () => {
    const res = await PUT(json('PUT', FORM), params)
    expect(res.status).toBe(200)
    expect(mocks.saveCompanyNumber).toHaveBeenCalledWith(expect.anything(), { ...FORM, twoStepPin: '', confirmarTroca: false })
  })

  it('PUT com dados inválidos (identificador com letras, PIN fora do formato) → 400 sem chamar o serviço', async () => {
    const res = await PUT(json('PUT', { ...FORM, wabaId: 'abc', twoStepPin: '12' }), params)
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.code).toBe('VALIDATION_ERROR')
    expect(body.details.map((issue: { path: string[] }) => issue.path[0]).sort()).toEqual(['twoStepPin', 'wabaId'])
    expect(mocks.saveCompanyNumber).not.toHaveBeenCalled()
  })

  it('recusa da Meta → 422 com o campo e o motivo', async () => {
    mocks.saveCompanyNumber.mockRejectedValue(fieldDomainError(422, 'O token expirou.', 'TOKEN_EXPIRED', 'accessToken'))
    const res = await PUT(json('PUT', FORM), params)
    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({ success: false, error: 'O token expirou.', code: 'TOKEN_EXPIRED', details: { fieldErrors: [{ field: 'accessToken', reason: 'O token expirou.' }] } })
  })

  it('sem settings.whatsapp.edit → 403 no PUT e no DELETE; sem settings.whatsapp.view → 403 no GET', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await PUT(json('PUT', FORM), params)).status).toBe(403)
    expect((await DELETE(new NextRequest(url, { method: 'DELETE' }), params)).status).toBe(403)
    expect((await GET(new NextRequest(url), params)).status).toBe(403)
    expect(mocks.saveCompanyNumber).not.toHaveBeenCalled()
    expect(mocks.removeCompanyNumber).not.toHaveBeenCalled()
  })

  it('slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await GET(new NextRequest(url), params)).status).toBe(404)
    expect((await PUT(json('PUT', FORM), params)).status).toBe(404)
    expect((await DELETE(new NextRequest(url, { method: 'DELETE' }), params)).status).toBe(404)
  })

  it('DELETE remove e devolve number null', async () => {
    const res = await DELETE(new NextRequest(url, { method: 'DELETE' }), params)
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ number: null })
    expect(mocks.removeCompanyNumber).toHaveBeenCalled()
  })
})

describe('PUT /api/{slug}/settings/whatsapp/read-receipt', () => {
  const target = 'http://x/api/acme/settings/whatsapp/read-receipt'

  it('grava o modo de confirmação de leitura', async () => {
    const res = await PUT_READ_RECEIPT(json('PUT', { confirmacaoLeitura: 'ao_abrir', digitando: true }, target), params)
    expect(res.status).toBe(200)
    expect(mocks.saveReadReceiptSettings).toHaveBeenCalledWith(expect.anything(), { confirmacaoLeitura: 'ao_abrir', digitando: true })
  })

  it('modo desconhecido → 400', async () => {
    const res = await PUT_READ_RECEIPT(json('PUT', { confirmacaoLeitura: 'sempre', digitando: true }, target), params)
    expect(res.status).toBe(400)
    expect(mocks.saveReadReceiptSettings).not.toHaveBeenCalled()
  })

  it('sem permissão → 403; sem acesso à empresa → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await PUT_READ_RECEIPT(json('PUT', { confirmacaoLeitura: 'ao_abrir', digitando: true }, target), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await PUT_READ_RECEIPT(json('PUT', { confirmacaoLeitura: 'ao_abrir', digitando: true }, target), params)).status).toBe(404)
  })
})
