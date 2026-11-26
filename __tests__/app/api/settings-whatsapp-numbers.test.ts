import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  listCompanyNumbers: vi.fn(),
  createCompanyNumber: vi.fn(),
  updateCompanyNumber: vi.fn(),
  removeCompanyNumber: vi.fn(),
  setCompanyNumberActive: vi.fn(),
  refreshCompanyNumber: vi.fn(),
  saveReadReceiptSettings: vi.fn(),
  listNumberOptions: vi.fn(),
}))

vi.mock('@/lib/db/models/WhatsAppWebInstance', async () => (await import('../../helpers/whatsapp-web')).noWebInstancesMock())
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), logAuditAction: vi.fn(), AcaoAuditoria: {} }))
vi.mock('@/features/whatsapp/numbers/number-service', () => ({
  listCompanyNumbers: mocks.listCompanyNumbers,
  createCompanyNumber: mocks.createCompanyNumber,
  getCompanyNumber: vi.fn(),
  updateCompanyNumber: mocks.updateCompanyNumber,
  removeCompanyNumber: mocks.removeCompanyNumber,
  setCompanyNumberActive: mocks.setCompanyNumberActive,
  refreshCompanyNumber: mocks.refreshCompanyNumber,
  saveReadReceiptSettings: mocks.saveReadReceiptSettings,
  listNumberOptions: mocks.listNumberOptions,
}))

import { GET as LIST, POST as CREATE } from '@/app/api/[slug]/settings/whatsapp/numbers/route'
import { DELETE, PUT } from '@/app/api/[slug]/settings/whatsapp/numbers/[numberId]/route'
import { PUT as ACTIVE } from '@/app/api/[slug]/settings/whatsapp/numbers/[numberId]/active/route'
import { PUT as READ_RECEIPT } from '@/app/api/[slug]/settings/whatsapp/numbers/[numberId]/read-receipt/route'
import { GET as OPTIONS } from '@/app/api/[slug]/whatsapp-numbers/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError, fieldDomainError } from '@/lib/auth/company-route'
import { companyCtx } from '../../helpers/auth'

const NUMBER_ID = 'abababababababababababab'
const params = { params: Promise.resolve({ slug: 'acme' }) }
const numberParams = { params: Promise.resolve({ slug: 'acme', numberId: NUMBER_ID }) }
const url = 'http://x/api/acme/settings/whatsapp/numbers'
const json = (method: string, body: unknown, target = url) => new NextRequest(target, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const FORM = { wabaId: '111', phoneNumberId: '222', appId: '333', accessToken: 'tok', appSecret: 'sec' }
const DTO = { id: NUMBER_ID, titulo: 'Comercial', ativo: true, wabaId: '111', phoneNumberId: '222', accessTokenConfigurado: true, appSecretConfigurado: true }
/** Perfil com tudo, menos as permissões dadas. */
const without = (...keys: string[]) => {
  const ctx = companyCtx(['admin'])
  return { ...ctx, can: (key: string) => !keys.includes(key) && ctx.can(key) }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.listCompanyNumbers.mockResolvedValue([DTO])
  mocks.createCompanyNumber.mockResolvedValue(DTO)
  mocks.updateCompanyNumber.mockResolvedValue(DTO)
  mocks.setCompanyNumberActive.mockResolvedValue({ ...DTO, ativo: false })
  mocks.saveReadReceiptSettings.mockResolvedValue(DTO)
  mocks.listNumberOptions.mockResolvedValue([{ id: NUMBER_ID, titulo: 'Comercial' }])
})

describe('/api/{slug}/settings/whatsapp/numbers (ZC-37)', () => {
  it('GET devolve os números sem segredos', async () => {
    const res = await LIST(new NextRequest(url), params)
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ numbers: [DTO] })
  })

  it('POST cadastra com o schema (rótulo e PIN com padrão vazio) e responde 201', async () => {
    const res = await CREATE(json('POST', { ...FORM, rotulo: ' Comercial ' }), params)
    expect(res.status).toBe(201)
    expect(mocks.createCompanyNumber).toHaveBeenCalledWith(expect.anything(), { ...FORM, rotulo: 'Comercial', twoStepPin: '' })
  })

  it('POST inválido → 400 sem chamar o serviço; mesmo número na empresa → 409 NUMBER_ALREADY_REGISTERED', async () => {
    const invalid = await CREATE(json('POST', { ...FORM, wabaId: 'abc', twoStepPin: '12' }), params)
    expect(invalid.status).toBe(400)
    expect(mocks.createCompanyNumber).not.toHaveBeenCalled()
    mocks.createCompanyNumber.mockRejectedValue(fieldDomainError(409, 'Este número já está cadastrado na empresa.', 'NUMBER_ALREADY_REGISTERED', 'phoneNumberId'))
    const duplicate = await CREATE(json('POST', FORM), params)
    expect(duplicate.status).toBe(409)
    expect((await duplicate.json()).code).toBe('NUMBER_ALREADY_REGISTERED')
  })

  it('PUT altera o número da rota; DELETE remove e devolve number null', async () => {
    expect((await PUT(json('PUT', FORM), numberParams)).status).toBe(200)
    expect(mocks.updateCompanyNumber).toHaveBeenCalledWith(expect.anything(), NUMBER_ID, expect.objectContaining({ phoneNumberId: '222' }))
    const removed = await DELETE(new NextRequest(url, { method: 'DELETE' }), numberParams)
    expect((await removed.json()).data).toEqual({ number: null })
    expect(mocks.removeCompanyNumber).toHaveBeenCalledWith(expect.anything(), NUMBER_ID)
  })

  it('PUT active liga/desliga com settings.whatsapp.select; sem ela → 403 (edit não basta)', async () => {
    const res = await ACTIVE(json('PUT', { ativo: false }), numberParams)
    expect(res.status).toBe(200)
    expect(mocks.setCompanyNumberActive).toHaveBeenCalledWith(expect.anything(), NUMBER_ID, { ativo: false })
    mocks.requireCompany.mockResolvedValue(without('settings.whatsapp.select'))
    expect((await ACTIVE(json('PUT', { ativo: false }), numberParams)).status).toBe(403)
    expect(mocks.setCompanyNumberActive).toHaveBeenCalledTimes(1)
  })

  it('número de outra empresa → 404 do serviço', async () => {
    mocks.updateCompanyNumber.mockRejectedValue(new DomainError(404, 'Número não encontrado', 'NUMBER_NOT_FOUND'))
    expect((await PUT(json('PUT', FORM), numberParams)).status).toBe(404)
  })

  it('confirmação de leitura por número; modo desconhecido → 400', async () => {
    const target = `${url}/${NUMBER_ID}/read-receipt`
    expect((await READ_RECEIPT(json('PUT', { confirmacaoLeitura: 'ao_abrir', digitando: true }, target), numberParams)).status).toBe(200)
    expect(mocks.saveReadReceiptSettings).toHaveBeenCalledWith(expect.anything(), NUMBER_ID, { confirmacaoLeitura: 'ao_abrir', digitando: true })
    expect((await READ_RECEIPT(json('PUT', { confirmacaoLeitura: 'sempre', digitando: true }, target), numberParams)).status).toBe(400)
  })

  it('sem settings.whatsapp.edit → 403 no POST, PUT e DELETE; sem view → 403 no GET', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await CREATE(json('POST', FORM), params)).status).toBe(403)
    expect((await PUT(json('PUT', FORM), numberParams)).status).toBe(403)
    expect((await DELETE(new NextRequest(url, { method: 'DELETE' }), numberParams)).status).toBe(403)
    expect((await LIST(new NextRequest(url), params)).status).toBe(403)
    expect(mocks.createCompanyNumber).not.toHaveBeenCalled()
    expect(mocks.removeCompanyNumber).not.toHaveBeenCalled()
  })

  it('slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await LIST(new NextRequest(url), params)).status).toBe(404)
    expect((await CREATE(json('POST', FORM), params)).status).toBe(404)
    expect((await ACTIVE(json('PUT', { ativo: true }), numberParams)).status).toBe(404)
    expect((await OPTIONS(new NextRequest('http://x/api/acme/whatsapp-numbers'), params)).status).toBe(404)
  })
})

describe('GET /api/{slug}/whatsapp-numbers (seletores de número)', () => {
  it('só os ativos; ?todos=true inclui os desativados', async () => {
    await OPTIONS(new NextRequest('http://x/api/acme/whatsapp-numbers'), params)
    expect(mocks.listNumberOptions).toHaveBeenLastCalledWith(expect.any(String), { includeInactive: false })
    await OPTIONS(new NextRequest('http://x/api/acme/whatsapp-numbers?todos=true'), params)
    expect(mocks.listNumberOptions).toHaveBeenLastCalledWith(expect.any(String), { includeInactive: true })
    // ZC-47: campanhas pedem só os números da Meta API.
    await OPTIONS(new NextRequest('http://x/api/acme/whatsapp-numbers?canal=meta'), params)
    expect(mocks.listNumberOptions).toHaveBeenLastCalledWith(expect.any(String), { includeInactive: false, canais: ['meta'] })
  })
})
