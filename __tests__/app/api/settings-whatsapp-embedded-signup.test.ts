import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'

/**
 * Rotas do Cadastro incorporado (ZC-81): empresa (404), permissão (403), corpo (400), configuração pública sem o App
 * Secret, o link `?conectar=meta`, a conclusão com PIN e o "Sincronizar de novo" da coexistência só nas 24 h.
 */

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  connect: vi.fn(),
  submitPin: vi.fn(),
  discard: vi.fn(),
  config: vi.fn(),
  number: null as Record<string, unknown> | null,
  graph: vi.fn(),
  log: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: mocks.log, warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: mocks.config }))
vi.mock('@/features/whatsapp/embedded-signup/connect-service', () => ({ connectEmbeddedSignupNumber: mocks.connect }))
vi.mock('@/features/whatsapp/embedded-signup/pin-service', () => ({ submitEmbeddedSignupPin: mocks.submitPin, discardEmbeddedSignupSession: mocks.discard }))
vi.mock('@/features/whatsapp/meta/graph-client', () => ({ graphRequest: mocks.graph }))
vi.mock('@/features/whatsapp/realtime', () => ({ publishWhatsAppEvent: vi.fn() }))
vi.mock('@/lib/crypto/secretBox', () => ({ decryptSecret: (box: { data: string }) => box.data, encryptSecret: (value: string) => ({ data: value }), isSecretBoxConfigured: () => true }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({
  WhatsAppNumber: {
    findOne: () => ({ lean: async () => mocks.number }),
    findOneAndUpdate: () => ({ lean: async () => mocks.number }),
  },
}))

import { GET as INFO, POST as CONNECT } from '@/app/api/[slug]/settings/whatsapp/numbers/embedded-signup/route'
import { POST as EVENTS } from '@/app/api/[slug]/settings/whatsapp/numbers/embedded-signup/events/route'
import { POST as PIN } from '@/app/api/[slug]/settings/whatsapp/numbers/embedded-signup/[sessaoId]/pin/route'
import { DELETE as DISCARD } from '@/app/api/[slug]/settings/whatsapp/numbers/embedded-signup/[sessaoId]/route'
import { POST as SYNC } from '@/app/api/[slug]/settings/whatsapp/numbers/[numberId]/coexistence-sync/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'
import { companyCtx, IDS } from '../../helpers/auth'

const BASE = 'http://x/api/acme/settings/whatsapp/numbers/embedded-signup'
const params = { params: Promise.resolve({ slug: 'acme' }) }
const SESSION = 'abababababababababababab'
const sessionParams = { params: Promise.resolve({ slug: 'acme', sessaoId: SESSION }) }
const json = (body: unknown, target = BASE) => new NextRequest(target, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const BODY = { code: 'AQD-code', wabaId: '111', phoneNumberId: '222', evento: 'FINISH' }
const without = (...keys: string[]) => {
  const ctx = companyCtx(['admin'])
  return { ...ctx, can: (key: string) => !keys.includes(key) && ctx.can(key) }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.config.mockResolvedValue({ zaturnoAppId: '1452304480322386', zaturnoAppSecret: 'segredo-do-app', embeddedSignupConfigId: '1471217707689297', sdkVersion: 'v27.0' })
  mocks.connect.mockResolvedValue({ id: 'n1', titulo: 'Comercial' })
  mocks.submitPin.mockResolvedValue({ id: 'n1', titulo: 'Comercial' })
})

describe('GET embedded-signup', () => {
  it('configuração pública (App ID, Config ID, versão do SDK), link da tela e orientação; nunca o App Secret', async () => {
    const res = await INFO(new NextRequest(BASE), params)
    expect(res.status).toBe(200)
    const body = await res.json()
    const slug = companyCtx(['admin']).company.slug
    expect(body.data).toEqual({
      config: { disponivel: true, appId: '1452304480322386', configId: '1471217707689297', sdkVersion: 'v27.0', motivo: null },
      link: `/${slug}/configuracoes/whatsapp/meta?conectar=meta`,
      orientacao: expect.arrayContaining([expect.stringContaining('Conectar com a Meta')]),
    })
    expect(JSON.stringify(body)).not.toContain('segredo-do-app')
  })

  it('sem App Secret ou Config ID na integração → indisponível com o motivo, sem valores', async () => {
    mocks.config.mockResolvedValue({ zaturnoAppId: '1452304480322386', sdkVersion: 'v27.0' })
    const body = await (await INFO(new NextRequest(BASE), params)).json()
    expect(body.data.config).toEqual({ disponivel: false, appId: null, configId: null, sdkVersion: 'v27.0', motivo: 'O Cadastro incorporado ainda não foi configurado pelo administrador do Zaturno.' })
  })

  it('empresa inexistente ou sem acesso → 404; sem settings.whatsapp.edit → 403', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await INFO(new NextRequest(BASE), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValue(without('settings.whatsapp.edit'))
    expect((await INFO(new NextRequest(BASE), params)).status).toBe(403)
  })
})

describe('POST embedded-signup', () => {
  it('conclui pelo serviço e responde 201', async () => {
    const res = await CONNECT(json(BODY), params)
    expect(res.status).toBe(201)
    expect(mocks.connect).toHaveBeenCalledWith(expect.anything(), { ...BODY, rotulo: '' })
  })

  it('corpo inválido (sem code, ids com letras, evento desconhecido) → 400 sem chamar o serviço', async () => {
    for (const body of [{ ...BODY, code: '' }, { ...BODY, wabaId: 'abc' }, { ...BODY, evento: 'FINISH_ONLY_WABA' }]) expect((await CONNECT(json(body), params)).status).toBe(400)
    expect(mocks.connect).not.toHaveBeenCalled()
  })

  it('PIN necessário → 409 TWO_STEP_PIN_REQUIRED com a sessão e a etapa', async () => {
    mocks.connect.mockRejectedValue(new DomainError(409, 'Informe o PIN', 'TWO_STEP_PIN_REQUIRED', { etapa: 'registro', sessaoId: SESSION }))
    const res = await CONNECT(json(BODY), params)
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'TWO_STEP_PIN_REQUIRED', details: { etapa: 'registro', sessaoId: SESSION } })
  })

  it('empresa inexistente → 404 sem chamar o serviço; sem permissão → 403', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await CONNECT(json(BODY), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValue(without('settings.whatsapp.edit'))
    expect((await CONNECT(json(BODY), params)).status).toBe(403)
    expect(mocks.connect).not.toHaveBeenCalled()
  })
})

describe('PIN, desistência e eventos do fluxo', () => {
  it('POST pin exige 6 dígitos e conclui pela sessão da rota', async () => {
    expect((await PIN(json({ twoStepPin: '12' }, `${BASE}/${SESSION}/pin`), sessionParams)).status).toBe(400)
    const res = await PIN(json({ twoStepPin: '135790' }, `${BASE}/${SESSION}/pin`), sessionParams)
    expect(res.status).toBe(201)
    expect(mocks.submitPin).toHaveBeenCalledWith(expect.anything(), SESSION, { twoStepPin: '135790' })
  })

  it('DELETE desiste da conexão pendente', async () => {
    expect((await DISCARD(new NextRequest(`${BASE}/${SESSION}`, { method: 'DELETE' }), sessionParams)).status).toBe(200)
    expect(mocks.discard).toHaveBeenCalledWith(expect.anything(), SESSION)
  })

  it('CANCEL vai só para o log com a empresa, a etapa e a mensagem da Meta', async () => {
    const res = await EVENTS(json({ evento: 'CANCEL', currentStep: 'PHONE_NUMBER_SETUP', errorId: null, errorMessage: 'Número inválido', sessionId: 's1', coexistenciaPedida: true }, `${BASE}/events`), params)
    expect(res.status).toBe(200)
    expect(mocks.log).toHaveBeenCalledWith(
      expect.objectContaining({ evento: 'CANCEL', etapaMeta: 'PHONE_NUMBER_SETUP', errorMessage: 'Número inválido', sessionId: 's1', tardio: false }),
      expect.stringContaining('cancelado'),
    )
  })

  it('ZC-86: encerramento sem evento da Meta também é registrado, com a coexistência pedida e o horário', async () => {
    const body = { evento: 'SEM_EVENTO', currentStep: null, errorId: null, errorMessage: null, sessionId: null, coexistenciaPedida: true, tardio: false, ocorridoEm: '2026-12-15T23:40:00.000Z' }
    expect((await EVENTS(json(body, `${BASE}/events`), params)).status).toBe(200)
    expect(mocks.log).toHaveBeenCalledWith(
      { evento: 'SEM_EVENTO', etapaMeta: null, errorId: null, errorMessage: null, sessionId: null, coexistenciaPedida: true, tardio: false, ocorridoEm: '2026-12-15T23:40:00.000Z' },
      '[whatsapp] Cadastro incorporado encerrado sem evento da Meta',
    )
    expect((await EVENTS(json({ ...body, evento: 'ERROR', tardio: true, sessionId: 's9' }, `${BASE}/events`), params)).status).toBe(200)
    expect(mocks.log).toHaveBeenLastCalledWith(expect.objectContaining({ evento: 'ERROR', tardio: true, sessionId: 's9' }), expect.stringContaining('Erro'))
  })

  it('ZC-86: code, token ou PIN no corpo → 400, sem log e sem ecoar o valor', async () => {
    const base = { evento: 'CANCEL', coexistenciaPedida: true }
    for (const extra of [{ code: 'AQD-secret' }, { accessToken: 'EAAG-secret' }, { twoStepPin: '135790' }]) {
      const res = await EVENTS(json({ ...base, ...extra }, `${BASE}/events`), params)
      expect(res.status).toBe(400)
      expect(await res.text()).not.toContain(Object.values(extra)[0])
    }
    expect((await EVENTS(json({ evento: 'OUTRO', coexistenciaPedida: true }, `${BASE}/events`), params)).status).toBe(400)
    expect(mocks.log).not.toHaveBeenCalled()
  })

  it('F4/F5: segredo dentro de errorMessage é mascarado antes do log e texto comprido é cortado, sem perder o registro', async () => {
    const errorMessage = `Falhou com access_token=EAAG-secreto-123 e PIN 135790. ${'y'.repeat(2000)}`
    const res = await EVENTS(json({ evento: 'ERROR', errorMessage, currentStep: 'Z'.repeat(400), sessionId: 'sess-1', coexistenciaPedida: true }, `${BASE}/events`), params)
    expect(res.status).toBe(200)
    const [fields] = mocks.log.mock.calls[0] as [Record<string, string>]
    expect(fields.errorMessage).not.toContain('EAAG-secreto-123')
    expect(fields.errorMessage).not.toContain('135790')
    expect(fields.errorMessage.length).toBe(500)
    expect(fields.etapaMeta.length).toBe(120)
    expect(fields.sessionId).toBe('sess-1')
  })

  it('F4 (rodada 2): PIN em JSON dentro de errorMessage não chega ao logger', async () => {
    const res = await EVENTS(json({ evento: 'ERROR', errorMessage: 'Falhou com {"pin":"135790","access_token":"EAAGabc"}', coexistenciaPedida: true }, `${BASE}/events`), params)
    expect(res.status).toBe(200)
    const logged = JSON.stringify(mocks.log.mock.calls)
    expect(logged).not.toContain('135790')
    expect(logged).not.toContain('EAAGabc')
  })

  it('eventos: empresa inexistente → 404 e sem settings.whatsapp.edit → 403, sem log', async () => {
    const body = { evento: 'SEM_EVENTO', coexistenciaPedida: true }
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await EVENTS(json(body, `${BASE}/events`), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValue(without('settings.whatsapp.edit'))
    expect((await EVENTS(json(body, `${BASE}/events`), params)).status).toBe(403)
    expect(mocks.log).not.toHaveBeenCalled()
  })
})

describe('POST coexistence-sync', () => {
  const numberParams = { params: Promise.resolve({ slug: 'acme', numberId: 'cdcdcdcdcdcdcdcdcdcdcdcd' }) }
  const number = (conectadoEm: Date | null) => ({
    _id: new Types.ObjectId('cdcdcdcdcdcdcdcdcdcdcdcd'), companyId: new Types.ObjectId(IDS.companyA), wabaId: '111', phoneNumberId: '222', appId: '1', ativo: true, rotulo: null,
    accessToken: { data: 'EAAG' }, appSecret: { data: 's' }, situacao: 'conectada', origem: 'embedded_signup', confirmacaoLeitura: 'nao_enviar', digitando: false, verificadoEm: null, updatedAt: new Date(),
    coexistencia: conectadoEm ? { conectadoEm, contatos: null, historico: null } : null,
  })

  it('dentro das 24 h pede contatos e histórico à Meta', async () => {
    mocks.number = number(new Date(Date.now() - 60 * 60 * 1000))
    mocks.graph.mockResolvedValue({ ok: true, status: 200, data: { request_id: 'r' } })
    const res = await SYNC(new NextRequest('http://x', { method: 'POST' }), numberParams)
    expect(res.status).toBe(200)
    expect(mocks.graph.mock.calls.map(([, options]) => (options as { json: { sync_type: string } }).json.sync_type)).toEqual(['smb_app_state_sync', 'history'])
  })

  it('depois das 24 h → 409 COEXISTENCE_SYNC_EXPIRED; número sem coexistência → 409 NOT_COEXISTENCE', async () => {
    mocks.number = number(new Date(Date.now() - 25 * 60 * 60 * 1000))
    const late = await SYNC(new NextRequest('http://x', { method: 'POST' }), numberParams)
    expect(late.status).toBe(409)
    expect(await late.json()).toMatchObject({ code: 'COEXISTENCE_SYNC_EXPIRED', error: 'A Meta só permite sincronizar nas 24 horas seguintes à conexão.' })
    mocks.number = number(null)
    expect(await (await SYNC(new NextRequest('http://x', { method: 'POST' }), numberParams)).json()).toMatchObject({ code: 'NOT_COEXISTENCE' })
    expect(mocks.graph).not.toHaveBeenCalled()
  })

  it('número de outra empresa → 404; sem permissão → 403', async () => {
    mocks.number = null
    expect((await SYNC(new NextRequest('http://x', { method: 'POST' }), numberParams)).status).toBe(404)
    mocks.requireCompany.mockResolvedValue(without('settings.whatsapp.edit'))
    expect((await SYNC(new NextRequest('http://x', { method: 'POST' }), numberParams)).status).toBe(403)
  })
})
