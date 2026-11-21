import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ graphRequest: vi.fn() }))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/whatsapp/meta/graph-client', () => ({ graphRequest: mocks.graphRequest }))

import { canSendFromHealth, checkToken, registerPhoneNumber, situacaoFrom } from '@/features/whatsapp/meta/account-validation'

const INPUT = { wabaId: 'W1', phoneNumberId: 'P1', accessToken: 'tok', appId: 'APP1', appSecret: 'sec' }
const SCOPES = ['whatsapp_business_messaging', 'whatsapp_business_management']
const okToken = (data: Record<string, unknown>) => mocks.graphRequest.mockResolvedValue({ ok: true, status: 200, data: { data } })
const graphError = (error: Record<string, unknown>) => mocks.graphRequest.mockResolvedValue({ ok: false, error: { message: 'erro', ...error } })

beforeEach(() => {
  vi.clearAllMocks()
})

describe('checkToken (debug_token)', () => {
  it('recusa 4xx da Meta que não é das credenciais do app → token inválido (não é "Meta fora")', async () => {
    graphError({ httpStatus: 400, code: 100, details: 'Invalid OAuth access token' })
    expect(await checkToken(INPUT)).toMatchObject({ code: 'TOKEN_INVALID', field: 'accessToken', retryable: false, reason: 'A Meta recusou o token: Invalid OAuth access token' })
    graphError({ httpStatus: 503 })
    expect(await checkToken(INPUT)).toMatchObject({ code: 'META_UNAVAILABLE', retryable: true })
  })

  it('token válido do mesmo app, com escopos e acesso à WABA → ok; chama com app token na query', async () => {
    okToken({ is_valid: true, app_id: 'APP1', scopes: SCOPES, granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: ['W1', 'W2'] }] })
    expect(await checkToken(INPUT)).toBe(true)
    expect(mocks.graphRequest).toHaveBeenCalledWith('debug_token', expect.objectContaining({ query: { input_token: 'tok', access_token: 'APP1|sec' } }))
  })

  it('token inválido ou expirado → campo accessToken', async () => {
    okToken({ is_valid: false, error: { message: 'sessão encerrada' } })
    expect(await checkToken(INPUT)).toMatchObject({ code: 'TOKEN_INVALID', field: 'accessToken', retryable: false, reason: 'O token é inválido: sessão encerrada' })
    okToken({ is_valid: false, expires_at: Math.floor(Date.now() / 1000) - 60 })
    expect(await checkToken(INPUT)).toMatchObject({ code: 'TOKEN_EXPIRED', field: 'accessToken', reason: 'O token expirou.' })
  })

  it('token de outro app → TOKEN_WRONG_APP', async () => {
    okToken({ is_valid: true, app_id: 'OUTRO', scopes: SCOPES })
    expect(await checkToken(INPUT)).toMatchObject({ code: 'TOKEN_WRONG_APP', field: 'accessToken' })
  })

  it('sem os escopos do WhatsApp → lista o que falta', async () => {
    okToken({ is_valid: true, app_id: 'APP1', scopes: ['whatsapp_business_messaging'] })
    expect(await checkToken(INPUT)).toMatchObject({ code: 'TOKEN_MISSING_SCOPE', field: 'accessToken', reason: 'O token não tem as permissões: whatsapp_business_management.' })
  })

  it('WABA fora dos alvos granulares → campo wabaId; sem alvos, aceita', async () => {
    okToken({ is_valid: true, app_id: 'APP1', scopes: SCOPES, granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: ['W9'] }] })
    expect(await checkToken(INPUT)).toMatchObject({ code: 'WABA_NOT_ACCESSIBLE', field: 'wabaId' })
    okToken({ is_valid: true, app_id: 'APP1', scopes: SCOPES, granular_scopes: [{ scope: 'whatsapp_business_management' }] })
    expect(await checkToken(INPUT)).toBe(true)
  })

  it('Meta recusa App ID/App Secret (190 ou 101 com 4xx) → campo appSecret', async () => {
    graphError({ httpStatus: 400, code: 190 })
    expect(await checkToken(INPUT)).toMatchObject({ code: 'APP_CREDENTIALS_INVALID', field: 'appSecret', retryable: false })
    graphError({ httpStatus: 400, code: 101 })
    expect(await checkToken(INPUT)).toMatchObject({ code: 'APP_CREDENTIALS_INVALID', field: 'appSecret' })
  })

  it('falha de rede ou 5xx → Meta indisponível, repetível', async () => {
    graphError({ httpStatus: 0, network: true, message: 'timeout' })
    expect(await checkToken(INPUT)).toMatchObject({ code: 'META_UNAVAILABLE', retryable: true })
    graphError({ httpStatus: 503, code: 190 })
    expect(await checkToken(INPUT)).toMatchObject({ code: 'META_UNAVAILABLE', retryable: true })
  })
})

describe('canSendFromHealth', () => {
  it('usa a entidade PHONE_NUMBER; bloqueio traz o motivo com o código da Meta', () => {
    expect(canSendFromHealth({ can_send_message: 'AVAILABLE', entities: [{ entity_type: 'WABA', can_send_message: 'BLOCKED' }, { entity_type: 'PHONE_NUMBER', can_send_message: 'AVAILABLE' }] })).toEqual({ podeEnviar: true, motivo: null })
    expect(canSendFromHealth({ entities: [{ entity_type: 'PHONE_NUMBER', can_send_message: 'BLOCKED', errors: [{ error_code: 141010, error_description: 'Número sem verificação' }] }] })).toEqual({ podeEnviar: false, motivo: 'Número sem verificação (Meta 141010)' })
    expect(canSendFromHealth({ entities: [{ entity_type: 'PHONE_NUMBER', can_send_message: 'BLOCKED' }] })).toEqual({ podeEnviar: false, motivo: 'Envio bloqueado pela Meta' })
  })

  it('agregado só vale sem entidades; ausente → desconhecido', () => {
    expect(canSendFromHealth({ can_send_message: 'LIMITED' })).toEqual({ podeEnviar: true, motivo: null })
    expect(canSendFromHealth({ can_send_message: 'AVAILABLE', entities: [{ entity_type: 'WABA', can_send_message: 'AVAILABLE' }] })).toEqual({ podeEnviar: null, motivo: null })
    expect(canSendFromHealth(undefined)).toEqual({ podeEnviar: null, motivo: null })
  })
})

describe('situacaoFrom', () => {
  it('restrita, em análise ou conectada', () => {
    expect(situacaoFrom({ status: 'CONNECTED' }, { account_review_status: 'APPROVED' }, true)).toBe('conectada')
    expect(situacaoFrom({ status: 'CONNECTED' }, null, false)).toBe('restrita')
    expect(situacaoFrom({ status: 'flagged' }, null, null)).toBe('restrita')
    expect(situacaoFrom({ status: 'CONNECTED' }, { account_review_status: 'PENDING' }, null)).toBe('em_analise')
    expect(situacaoFrom({ status: 'UNVERIFIED' }, null, null)).toBe('em_analise')
    expect(situacaoFrom({ status: 'CONNECTED' }, { account_review_status: 'REJECTED' }, null)).toBe('restrita')
  })
})

describe('registerPhoneNumber', () => {
  it('registro confirmado → ok, com o PIN no corpo', async () => {
    mocks.graphRequest.mockResolvedValue({ ok: true, status: 200, data: { success: true } })
    expect(await registerPhoneNumber('P1', 'tok', '123456')).toBe(true)
    expect(mocks.graphRequest).toHaveBeenCalledWith('P1/register', expect.objectContaining({ method: 'POST', token: 'tok', json: { messaging_product: 'whatsapp', pin: '123456' } }))
    mocks.graphRequest.mockResolvedValue({ ok: true, status: 200, data: { success: false } })
    expect(await registerPhoneNumber('P1', 'tok', '123456')).toMatchObject({ code: 'CLOUD_API_REGISTRATION_FAILED', retryable: true })
  })

  it('mapeia os erros de registro da Meta', async () => {
    const cases: Array<[Record<string, unknown>, Record<string, unknown>]> = [
      [{ httpStatus: 400, code: 133005 }, { code: 'TWO_STEP_PIN_MISMATCH', field: 'twoStepPin', retryable: false }],
      [{ httpStatus: 400, code: 133008 }, { code: 'TWO_STEP_PIN_LOCKED', field: 'twoStepPin', retryable: true }],
      [{ httpStatus: 400, code: 133009 }, { code: 'TWO_STEP_PIN_LOCKED', retryable: true }],
      [{ httpStatus: 400, code: 133006 }, { code: 'PHONE_NUMBER_REVERIFICATION_REQUIRED', field: 'phoneNumberId', retryable: false }],
      [{ httpStatus: 400, code: 133015 }, { code: 'REGISTRATION_RATE_LIMITED', retryable: true }],
      [{ httpStatus: 400, code: 133016 }, { code: 'REGISTRATION_RATE_LIMITED', retryable: true }],
      [{ httpStatus: 400, code: 100, details: 'This phone number is already in use on WhatsApp app' }, { code: 'PHONE_NUMBER_IN_USE_ON_WHATSAPP_APP', field: 'phoneNumberId', retryable: false }],
      [{ httpStatus: 502, code: 1 }, { code: 'META_UNAVAILABLE', retryable: true }],
      [{ httpStatus: 0, network: true }, { code: 'META_UNAVAILABLE', retryable: true }],
      [{ httpStatus: 400, code: 133004 }, { code: 'META_UNAVAILABLE', retryable: true }],
      [{ httpStatus: 400, code: 100, details: 'Parâmetro inválido' }, { code: 'CLOUD_API_REGISTRATION_FAILED', retryable: false, reason: 'A Meta recusou o registro do número na Cloud API: Parâmetro inválido' }],
    ]
    for (const [error, expected] of cases) {
      graphError(error)
      expect(await registerPhoneNumber('P1', 'tok', '000000')).toMatchObject({ ok: false, ...expected })
    }
  })
})
