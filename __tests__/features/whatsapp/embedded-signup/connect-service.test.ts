import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { planLimitsMock } from '../../../helpers/plan-limits'

/**
 * Cadastro incorporado (ZC-81): conexão pelo backend depois do fluxo da Meta — pré-checagens antes de gastar o code,
 * etapas na ordem, nada gravado em falha, PIN pedido quando a verificação em duas etapas foi definida fora (D1),
 * coexistência sem `/register` e com o pedido de contatos e histórico (D2) e a conclusão com o PIN.
 */

const mocks = vi.hoisted(() => ({
  duplicate: false,
  count: 2,
  saved: null as Record<string, unknown> | null,
  session: null as Record<string, unknown> | null,
  create: vi.fn(),
  updateMany: vi.fn(),
  numberUpdate: vi.fn(),
  sessionCreate: vi.fn(),
  sessionDelete: vi.fn(),
  sessionInc: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
  invalidate: vi.fn(),
  link: vi.fn(),
  exchange: vi.fn(),
  secrets: vi.fn(),
  graph: vi.fn(),
  checkToken: vi.fn(),
  readNumberSnapshot: vi.fn(),
  phoneNumberBelongsToWaba: vi.fn(),
  subscribeApp: vi.fn(),
  registerPhoneNumber: vi.fn(),
  log: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: mocks.log, warn: mocks.log, error: mocks.log }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('mongoose', async (original) => {
  const actual = await original<typeof import('mongoose')>()
  const collection = () => ({ updateOne: vi.fn(async () => ({ matchedCount: 1 })) })
  const session = { withTransaction: <T,>(work: () => Promise<T>) => work() }
  const getClient = () => ({ withSession: <T,>(work: (value: typeof session) => Promise<T>) => work(session) })
  return { ...actual, default: { ...actual.default, connection: { db: { collection }, getClient } } }
})
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/whatsapp/realtime', () => ({ publishWhatsAppEvent: mocks.publish }))
vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/lib/crypto/secretBox', () => ({
  isSecretBoxConfigured: () => true,
  encryptSecret: (plain: string) => ({ v: 1, data: `enc:${plain}` }),
  decryptSecret: (box: { data: string }) => box.data.slice(4),
}))
vi.mock('@/features/whatsapp/meta/app-secret-index', () => ({ invalidateAppSecretIndex: mocks.invalidate }))
vi.mock('@/features/whatsapp/numbers/link-number', () => ({ linkUnassignedToNumber: mocks.link }))
vi.mock('@/features/whatsapp/embedded-signup/exchange-code', () => ({ exchangeCodeForToken: mocks.exchange }))
vi.mock('@/features/whatsapp/embedded-signup/config', () => ({ getEmbeddedSignupSecrets: mocks.secrets, EMBEDDED_SIGNUP_UNAVAILABLE_MESSAGE: 'O Cadastro incorporado ainda não foi configurado pelo administrador do Zaturno.' }))
vi.mock('@/features/whatsapp/meta/graph-client', () => ({ graphRequest: mocks.graph }))
vi.mock('@/features/whatsapp/meta/account-validation', () => ({
  checkToken: mocks.checkToken,
  readNumberSnapshot: mocks.readNumberSnapshot,
  phoneNumberBelongsToWaba: mocks.phoneNumberBelongsToWaba,
  subscribeApp: mocks.subscribeApp,
  registerPhoneNumber: mocks.registerPhoneNumber,
}))
vi.mock('@/lib/db/models/WhatsAppNumber', () => {
  const chain = (value: () => unknown) => {
    const query = { sort: () => query, select: () => query, lean: async () => value() }
    return query
  }
  const applySet = (doc: Record<string, unknown>, $set: Record<string, unknown>) => {
    const next: Record<string, unknown> = structuredClone(doc)
    for (const [key, value] of Object.entries($set)) {
      const [head, tail] = key.split('.') as [string, string | undefined]
      if (tail) next[head] = { ...((next[head] as Record<string, unknown>) ?? {}), [tail]: value }
      else next[head] = value
    }
    return next
  }
  return {
    WhatsAppNumber: {
      exists: async () => mocks.duplicate,
      find: () => chain(() => []),
      countDocuments: async () => mocks.count,
      create: async ([doc]: Array<Record<string, unknown>>) => {
        mocks.create(doc)
        mocks.saved = { _id: SAVED_ID, createdAt: new Date(), updatedAt: new Date(), ...doc }
        return [{ toObject: () => mocks.saved }]
      },
      findOne: () => ({ lean: async () => mocks.saved }),
      findOneAndUpdate: (_filter: unknown, update: { $set: Record<string, unknown> }) => {
        mocks.numberUpdate(update)
        mocks.saved = applySet(mocks.saved ?? {}, update.$set)
        return { lean: async () => mocks.saved }
      },
      updateMany: mocks.updateMany,
    },
  }
})
vi.mock('@/lib/db/models/WhatsAppEmbeddedSignupSession', () => ({
  EMBEDDED_SIGNUP_SESSION_TTL_MS: 30 * 60 * 1000,
  WhatsAppEmbeddedSignupSession: {
    deleteMany: vi.fn(),
    create: async (doc: Record<string, unknown>) => {
      mocks.sessionCreate(doc)
      mocks.session = { _id: SESSION_ID, ...doc }
      return mocks.session
    },
    findOne: (filter: { companyId: unknown; userId: unknown }) => ({
      lean: async () => (mocks.session && String(filter.companyId) === String(mocks.session.companyId) && String(filter.userId) === String(mocks.session.userId) ? mocks.session : null),
    }),
    deleteOne: mocks.sessionDelete,
    updateOne: mocks.sessionInc,
  },
}))

import { connectEmbeddedSignupNumber } from '@/features/whatsapp/embedded-signup/connect-service'
import { submitEmbeddedSignupPin } from '@/features/whatsapp/embedded-signup/pin-service'
import { assertCanAdd, PlanLimitError } from '@/features/company-plan/services/plan-limits'
import { DomainError } from '@/lib/auth/company-route'
import { companyCtx, IDS } from '../../../helpers/auth'

const SAVED_ID = new Types.ObjectId()
const SESSION_ID = new Types.ObjectId()
const CODE = 'AQD-codigo-da-meta'
const TOKEN = 'EAAG-token-de-negocio'
const APP = { appId: '1452304480322386', appSecret: 'segredo-do-app-zaturno' }
const SNAPSHOT = { displayPhoneNumber: '+55 41 4000-0000', verifiedName: 'Acme', platformType: 'NOT_APPLICABLE', qualidade: 'GREEN', limiteTier: 'TIER_1K', limiteFonte: 'numero', podeEnviar: true, situacao: 'conectada', situacaoMotivo: null }
const input = (overrides: Record<string, unknown> = {}) => ({ code: CODE, wabaId: '111', phoneNumberId: '222', evento: 'FINISH' as const, rotulo: '', ...overrides })
const admin = () => companyCtx(['admin'])

async function domainError(promise: Promise<unknown>): Promise<DomainError> {
  try {
    await promise
  } catch (error) {
    if (error instanceof DomainError) return error
    throw error
  }
  throw new Error('esperava DomainError')
}

const order: string[] = []
beforeEach(() => {
  vi.clearAllMocks()
  order.length = 0
  mocks.duplicate = false
  mocks.count = 2
  mocks.saved = null
  mocks.session = null
  mocks.secrets.mockResolvedValue(APP)
  mocks.exchange.mockImplementation(async () => (order.push('troca'), { ok: true, accessToken: TOKEN }))
  mocks.checkToken.mockImplementation(async () => (order.push('token'), true))
  mocks.readNumberSnapshot.mockImplementation(async () => (order.push('leitura'), { ok: true, snapshot: SNAPSHOT }))
  mocks.phoneNumberBelongsToWaba.mockImplementation(async () => (order.push('waba'), true))
  mocks.subscribeApp.mockImplementation(async () => (order.push('inscricao'), true))
  mocks.registerPhoneNumber.mockImplementation(async () => (order.push('registro'), true))
  mocks.graph.mockImplementation(async (path: string, options: { json: { sync_type: string } }) => (order.push(`${path}:${options.json.sync_type}`), { ok: true, status: 200, data: { request_id: 'req-1' } }))
})

describe('connectEmbeddedSignupNumber', () => {
  it('caminho feliz: etapas na ordem, origem embedded_signup, App do Zaturno e token cifrados, auditoria e resposta sem segredos', async () => {
    const dto = await connectEmbeddedSignupNumber(admin(), input({ rotulo: 'Comercial' }))
    expect(order).toEqual(['troca', 'token', 'leitura', 'waba', 'inscricao', 'registro'])
    expect(mocks.exchange).toHaveBeenCalledWith(CODE, APP)
    expect(mocks.checkToken).toHaveBeenCalledWith({ wabaId: '111', phoneNumberId: '222', accessToken: TOKEN, ...APP })
    expect(mocks.subscribeApp).toHaveBeenCalledWith('111', TOKEN)
    const pin = mocks.registerPhoneNumber.mock.calls[0]![2] as string
    expect(pin).toMatch(/^\d{6}$/)
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({
      companyId: new Types.ObjectId(IDS.companyA),
      origem: 'embedded_signup',
      ativo: true,
      rotulo: 'Comercial',
      appId: APP.appId,
      accessToken: { v: 1, data: `enc:${TOKEN}` },
      appSecret: { v: 1, data: `enc:${APP.appSecret}` },
      twoStepPin: { v: 1, data: `enc:${pin}` },
      cloudApiRegistration: expect.objectContaining({ outcome: 'registered' }),
    })
    const audit = mocks.recordAudit.mock.calls[0]![0]
    expect(audit).toMatchObject({ acao: 'CRIAR', entidade: 'NumeroWhatsApp', depois: expect.objectContaining({ origem: 'embedded_signup', coexistencia: false }) })
    for (const secret of [CODE, TOKEN, APP.appSecret, pin]) {
      expect(JSON.stringify(audit)).not.toContain(secret)
      expect(JSON.stringify(dto)).not.toContain(secret)
      expect(JSON.stringify(mocks.log.mock.calls)).not.toContain(secret)
    }
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'whatsapp-number-updated', { numberId: String(SAVED_ID), acao: 'cadastrado' })
    expect(mocks.invalidate).toHaveBeenCalled()
    expect(dto).toMatchObject({ origem: 'embedded_signup', displayPhoneNumber: '+55 41 4000-0000', coexistencia: null })
    expect(mocks.graph).not.toHaveBeenCalled()
  })

  it('primeiro número da empresa: liga a ele o que estava sem número', async () => {
    mocks.count = 1
    await connectEmbeddedSignupNumber(admin(), input())
    expect(mocks.link).toHaveBeenCalledWith(expect.anything(), SAVED_ID)
  })

  it('integração sem App do Zaturno → 409 EMBEDDED_SIGNUP_UNAVAILABLE sem gastar o code', async () => {
    mocks.secrets.mockResolvedValue(null)
    expect(await domainError(connectEmbeddedSignupNumber(admin(), input()))).toMatchObject({ status: 409, code: 'EMBEDDED_SIGNUP_UNAVAILABLE' })
    expect(mocks.exchange).not.toHaveBeenCalled()
  })

  it('número já cadastrado na empresa e teto do plano: recusados ANTES de trocar o code', async () => {
    mocks.duplicate = true
    expect(await domainError(connectEmbeddedSignupNumber(admin(), input()))).toMatchObject({ status: 409, code: 'NUMBER_ALREADY_REGISTERED' })
    mocks.duplicate = false
    vi.mocked(assertCanAdd).mockRejectedValueOnce(new PlanLimitError({ feature: 'numeros_whatsapp', plano: 'Lua', limite: 1, necessario: 1, saldo: 0 }, false))
    await expect(connectEmbeddedSignupNumber(admin(), input())).rejects.toBeInstanceOf(PlanLimitError)
    expect(mocks.exchange).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('sem settings.whatsapp.edit → 403', async () => {
    expect((await domainError(connectEmbeddedSignupNumber(companyCtx(['vendedor']), input()))).status).toBe(403)
    expect(mocks.exchange).not.toHaveBeenCalled()
  })

  it('code expirado → 422 na etapa troca_codigo, nada gravado', async () => {
    mocks.exchange.mockResolvedValue({ ok: false, code: 'EMBEDDED_SIGNUP_CODE_INVALID', reason: 'O código da Meta expirou ou já foi usado. Conecte de novo.', retryable: false })
    const error = await domainError(connectEmbeddedSignupNumber(admin(), input()))
    expect(error).toMatchObject({ status: 422, code: 'EMBEDDED_SIGNUP_CODE_INVALID', details: { etapa: 'troca_codigo' } })
    expect(error.message).toBe('Autorização da Meta: O código da Meta expirou ou já foi usado. Conecte de novo.')
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('falha no registro → 422 com a etapa registro e NADA gravado (nem auditoria nem evento)', async () => {
    mocks.registerPhoneNumber.mockResolvedValue({ ok: false, code: 'PHONE_NUMBER_IN_USE_ON_WHATSAPP_APP', reason: 'O número está em uso no app WhatsApp de um celular.', field: 'phoneNumberId', retryable: false })
    const error = await domainError(connectEmbeddedSignupNumber(admin(), input()))
    expect(error).toMatchObject({ status: 422, code: 'PHONE_NUMBER_IN_USE_ON_WHATSAPP_APP', details: expect.objectContaining({ etapa: 'registro' }) })
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('Meta fora do ar na inscrição do webhook → 503 na etapa inscricao_webhook', async () => {
    mocks.subscribeApp.mockResolvedValue({ ok: false, code: 'APP_SUBSCRIPTION_FAILED', reason: 'Meta fora', retryable: true })
    expect(await domainError(connectEmbeddedSignupNumber(admin(), input()))).toMatchObject({ status: 503, details: { etapa: 'inscricao_webhook' } })
  })

  it('D1: PIN gerado recusado (2FA definida fora) → 409 TWO_STEP_PIN_REQUIRED com a sessão; nenhum número gravado; token só cifrado', async () => {
    mocks.registerPhoneNumber.mockResolvedValue({ ok: false, code: 'TWO_STEP_PIN_MISMATCH', reason: 'PIN não confere', field: 'twoStepPin', retryable: false })
    const error = await domainError(connectEmbeddedSignupNumber(admin(), input({ rotulo: 'Comercial' })))
    expect(error).toMatchObject({ status: 409, code: 'TWO_STEP_PIN_REQUIRED', details: { etapa: 'registro', sessaoId: String(SESSION_ID) } })
    expect(mocks.sessionCreate).toHaveBeenCalledWith(expect.objectContaining({ wabaId: '111', phoneNumberId: '222', rotulo: 'Comercial', appId: APP.appId, accessToken: { v: 1, data: `enc:${TOKEN}` } }))
    expect(mocks.create).not.toHaveBeenCalled()
    expect(JSON.stringify(error.details)).not.toContain(TOKEN)
  })

  it('D2: coexistência não chama /register, grava sem PIN e pede contatos e histórico à Meta', async () => {
    const dto = await connectEmbeddedSignupNumber(admin(), input({ evento: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' }))
    expect(mocks.registerPhoneNumber).not.toHaveBeenCalled()
    expect(order).toEqual(['troca', 'token', 'leitura', 'waba', 'inscricao', '222/smb_app_data:smb_app_state_sync', '222/smb_app_data:history'])
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ twoStepPin: null, cloudApiRegistration: expect.objectContaining({ outcome: 'already_registered', warning: null }), coexistencia: { contatos: null, historico: null } })
    expect(mocks.graph).toHaveBeenCalledWith('222/smb_app_data', expect.objectContaining({ method: 'POST', token: TOKEN, json: { messaging_product: 'whatsapp', sync_type: 'history' } }))
    expect(dto.coexistencia).toMatchObject({ podeSincronizar: true, contatos: { situacao: 'solicitada' }, historico: { situacao: 'solicitada' } })
  })

  it('D9: falha no pedido de sincronização mantém o número conectado e marca "falhou" com o motivo', async () => {
    mocks.graph.mockResolvedValue({ ok: false, error: { httpStatus: 400, message: 'Sync window expired' } })
    const dto = await connectEmbeddedSignupNumber(admin(), input({ evento: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' }))
    expect(mocks.create).toHaveBeenCalledTimes(1)
    expect(dto.coexistencia?.contatos).toMatchObject({ situacao: 'falhou', motivo: expect.stringContaining('Sync window expired') })
    expect(dto.coexistencia?.historico?.situacao).toBe('falhou')
  })
})

describe('submitEmbeddedSignupPin (D1)', () => {
  async function pendingSession() {
    mocks.registerPhoneNumber.mockResolvedValueOnce({ ok: false, code: 'TWO_STEP_PIN_MISMATCH', reason: 'PIN não confere', field: 'twoStepPin', retryable: false })
    await domainError(connectEmbeddedSignupNumber(admin(), input({ rotulo: 'Comercial' })))
    vi.clearAllMocks()
  }

  it('PIN certo: registra com o PIN, grava o número com ele, copia para os outros cadastros e apaga a sessão', async () => {
    await pendingSession()
    const dto = await submitEmbeddedSignupPin(admin(), String(SESSION_ID), { twoStepPin: '135790' })
    expect(mocks.exchange).not.toHaveBeenCalled()
    expect(mocks.registerPhoneNumber).toHaveBeenCalledWith('222', TOKEN, '135790')
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ origem: 'embedded_signup', rotulo: 'Comercial', twoStepPin: { v: 1, data: 'enc:135790' } })
    expect(mocks.updateMany).toHaveBeenCalledWith({ phoneNumberId: '222', _id: { $ne: SAVED_ID } }, { $set: { twoStepPin: { v: 1, data: 'enc:135790' } } })
    expect(mocks.sessionDelete).toHaveBeenCalled()
    expect(JSON.stringify(dto)).not.toContain('135790')
  })

  it('PIN errado → 422 no campo twoStepPin; a sessão continua e conta a tentativa', async () => {
    await pendingSession()
    mocks.registerPhoneNumber.mockResolvedValue({ ok: false, code: 'TWO_STEP_PIN_MISMATCH', reason: 'O PIN informado não confere com a verificação em duas etapas atual do número.', field: 'twoStepPin', retryable: false })
    const error = await domainError(submitEmbeddedSignupPin(admin(), String(SESSION_ID), { twoStepPin: '000000' }))
    expect(error).toMatchObject({ status: 422, code: 'TWO_STEP_PIN_MISMATCH', details: expect.objectContaining({ etapa: 'registro', fieldErrors: [expect.objectContaining({ field: 'twoStepPin' })] }) })
    expect(mocks.sessionInc).toHaveBeenCalled()
    expect(mocks.sessionDelete).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('sessão vencida → 410 e é apagada', async () => {
    await pendingSession()
    mocks.session!.expiraEm = new Date(Date.now() - 1000)
    expect(await domainError(submitEmbeddedSignupPin(admin(), String(SESSION_ID), { twoStepPin: '135790' }))).toMatchObject({ status: 410, code: 'EMBEDDED_SIGNUP_EXPIRED' })
    expect(mocks.sessionDelete).toHaveBeenCalled()
    expect(mocks.registerPhoneNumber).not.toHaveBeenCalled()
  })

  it('sessão de outra pessoa ou inexistente → 404', async () => {
    await pendingSession()
    mocks.session!.userId = new Types.ObjectId()
    expect((await domainError(submitEmbeddedSignupPin(admin(), String(SESSION_ID), { twoStepPin: '135790' }))).status).toBe(404)
    expect((await domainError(submitEmbeddedSignupPin(admin(), 'nao-e-id', { twoStepPin: '135790' }))).status).toBe(404)
  })

  it('teto do plano atingido entre a conexão e o PIN → PLAN_LIMIT_REACHED sem registrar', async () => {
    await pendingSession()
    vi.mocked(assertCanAdd).mockRejectedValueOnce(new PlanLimitError({ feature: 'numeros_whatsapp', plano: 'Lua', limite: 1, necessario: 1, saldo: 0 }, false))
    await expect(submitEmbeddedSignupPin(admin(), String(SESSION_ID), { twoStepPin: '135790' })).rejects.toBeInstanceOf(PlanLimitError)
    expect(mocks.registerPhoneNumber).not.toHaveBeenCalled()
  })
})
