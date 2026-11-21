import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  existing: null as Record<string, unknown> | null,
  others: [] as Array<Record<string, unknown>>,
  findOneAndUpdate: vi.fn(),
  updateMany: vi.fn(),
  deleteOne: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
  invalidate: vi.fn(),
  failPending: vi.fn(),
  checkToken: vi.fn(),
  readNumberSnapshot: vi.fn(),
  phoneNumberBelongsToWaba: vi.fn(),
  subscribeApp: vi.fn(),
  registerPhoneNumber: vi.fn(),
  boxConfigured: true,
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/whatsapp/realtime', () => ({ publishWhatsAppEvent: mocks.publish }))
vi.mock('@/lib/crypto/secretBox', () => ({
  isSecretBoxConfigured: () => mocks.boxConfigured,
  encryptSecret: (plain: string) => ({ v: 1, data: `enc:${plain}` }),
  decryptSecret: (box: { data: string }) => {
    if (!box.data.startsWith('enc:')) throw new Error('indecifrável')
    return box.data.slice(4)
  },
}))
vi.mock('@/features/whatsapp/meta/app-secret-index', () => ({ invalidateAppSecretIndex: mocks.invalidate }))
vi.mock('@/features/campaigns/dispatch/number-removed', () => ({ failPendingCampaignsWithoutNumber: mocks.failPending }))
vi.mock('@/features/whatsapp/meta/account-validation', () => ({
  checkToken: mocks.checkToken,
  readNumberSnapshot: mocks.readNumberSnapshot,
  phoneNumberBelongsToWaba: mocks.phoneNumberBelongsToWaba,
  subscribeApp: mocks.subscribeApp,
  registerPhoneNumber: mocks.registerPhoneNumber,
}))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({
  WhatsAppNumber: {
    findOne: () => ({ lean: async () => mocks.existing }),
    find: () => ({ sort: () => ({ select: () => ({ lean: async () => mocks.others }) }) }),
    findOneAndUpdate: (filter: unknown, update: { $set: Record<string, unknown>; $setOnInsert?: Record<string, unknown> }, options: unknown) => {
      mocks.findOneAndUpdate(filter, update, options)
      return { lean: async () => ({ _id: SAVED_ID, companyId: 'c', confirmacaoLeitura: 'nao_enviar', digitando: false, updatedAt: new Date(), ...(mocks.existing ?? {}), ...update.$set }) }
    },
    updateMany: mocks.updateMany,
    deleteOne: mocks.deleteOne,
  },
}))

import { removeCompanyNumber, saveCompanyNumber, toNumberDto } from '@/features/whatsapp/numbers/number-service'
import { DomainError } from '@/lib/auth/company-route'
import { companyCtx, IDS } from '../../../helpers/auth'

const SAVED_ID = new Types.ObjectId()
const TOKEN = 'EAAG-token-super-secreto'
const APP_SECRET = 'app-secret-super-secreto'
const PIN = '246810'
const SNAPSHOT = { displayPhoneNumber: '+55 41 4000-0000', verifiedName: 'Acme', platformType: 'NOT_APPLICABLE', qualidade: 'GREEN', limiteTier: 'TIER_1K', limiteFonte: 'numero', podeEnviar: true, situacao: 'conectada', situacaoMotivo: null }
const form = (overrides: Record<string, unknown> = {}) => ({ wabaId: '111', phoneNumberId: '222', appId: '333', accessToken: TOKEN, appSecret: APP_SECRET, twoStepPin: '', confirmarTroca: false, ...overrides })
const existingDoc = (overrides: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId(),
  companyId: new Types.ObjectId(IDS.companyA),
  wabaId: '111',
  phoneNumberId: '222',
  appId: '333',
  accessToken: { v: 1, data: 'enc:token-antigo' },
  appSecret: { v: 1, data: 'enc:secret-antigo' },
  twoStepPin: null,
  displayPhoneNumber: '+55 41 4000-0000',
  verifiedName: 'Acme',
  situacao: 'conectada',
  origem: 'manual',
  confirmacaoLeitura: 'nao_enviar',
  digitando: false,
  verificadoEm: null,
  updatedAt: new Date(),
  ...overrides,
})

async function domainError(promise: Promise<unknown>): Promise<DomainError> {
  try {
    await promise
  } catch (error) {
    if (error instanceof DomainError) return error
    throw error
  }
  throw new Error('esperava DomainError')
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.existing = null
  mocks.others = []
  mocks.boxConfigured = true
  mocks.checkToken.mockResolvedValue(true)
  mocks.readNumberSnapshot.mockResolvedValue({ ok: true, snapshot: SNAPSHOT })
  mocks.phoneNumberBelongsToWaba.mockResolvedValue(true)
  mocks.subscribeApp.mockResolvedValue(true)
  mocks.registerPhoneNumber.mockResolvedValue(true)
})

describe('saveCompanyNumber', () => {
  it('sem settings.whatsapp.edit → 403 sem tocar na Meta', async () => {
    const error = await domainError(saveCompanyNumber(companyCtx(['vendedor']), form()))
    expect(error.status).toBe(403)
    expect(mocks.checkToken).not.toHaveBeenCalled()
  })

  it('primeiro cadastro sem token ou sem App Secret → 422 apontando o campo', async () => {
    const noToken = await domainError(saveCompanyNumber(companyCtx(['admin']), form({ accessToken: '' })))
    expect(noToken.status).toBe(422)
    expect(noToken.details).toEqual({ fieldErrors: [{ field: 'accessToken', reason: 'Token de acesso: obrigatório' }] })
    const noSecret = await domainError(saveCompanyNumber(companyCtx(['admin']), form({ appSecret: '' })))
    expect(noSecret.status).toBe(422)
    expect(noSecret.details).toEqual({ fieldErrors: [{ field: 'appSecret', reason: 'App Secret: obrigatório' }] })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('trocar App ID sem informar o App Secret novo → 422 no campo appSecret', async () => {
    mocks.existing = existingDoc()
    const error = await domainError(saveCompanyNumber(companyCtx(['admin']), form({ appId: '999', appSecret: '' })))
    expect(error.status).toBe(422)
    expect(error.details).toEqual({ fieldErrors: [{ field: 'appSecret', reason: 'App Secret: obrigatório ao trocar o App ID' }] })
  })

  it('troca de número sem confirmarTroca → 409 NUMBER_SWAP_CONFIRMATION_REQUIRED', async () => {
    mocks.existing = existingDoc()
    const error = await domainError(saveCompanyNumber(companyCtx(['admin']), form({ phoneNumberId: '777' })))
    expect(error.status).toBe(409)
    expect(error.code).toBe('NUMBER_SWAP_CONFIRMATION_REQUIRED')
    expect(mocks.checkToken).not.toHaveBeenCalled()
  })

  it('validação recusada pela Meta → 422 e nada é gravado', async () => {
    mocks.checkToken.mockResolvedValue({ ok: false, code: 'TOKEN_WRONG_APP', reason: 'Token de outro app', field: 'accessToken', retryable: false })
    const error = await domainError(saveCompanyNumber(companyCtx(['admin']), form()))
    expect(error.status).toBe(422)
    expect(error.code).toBe('TOKEN_WRONG_APP')
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()

    mocks.checkToken.mockResolvedValue(true)
    mocks.phoneNumberBelongsToWaba.mockResolvedValue({ ok: false, code: 'PHONE_NUMBER_NOT_IN_WABA', reason: 'fora', field: 'phoneNumberId', retryable: false })
    expect((await domainError(saveCompanyNumber(companyCtx(['admin']), form()))).status).toBe(422)
    mocks.phoneNumberBelongsToWaba.mockResolvedValue(true)
    mocks.subscribeApp.mockResolvedValue({ ok: false, code: 'APP_SUBSCRIPTION_FAILED', reason: 'Meta fora', retryable: true })
    expect((await domainError(saveCompanyNumber(companyCtx(['admin']), form()))).status).toBe(503)
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('chave de criptografia ausente → 409 sem gravar', async () => {
    mocks.boxConfigured = false
    const error = await domainError(saveCompanyNumber(companyCtx(['admin']), form()))
    expect(error.status).toBe(409)
    expect(error.code).toBe('ENCRYPTION_KEY_MISSING')
  })

  it('caminho feliz: grava segredos cifrados, audita sem segredos, publica e invalida o índice', async () => {
    const dto = await saveCompanyNumber(companyCtx(['admin']), form({ twoStepPin: PIN }))
    const [filter, update, options] = mocks.findOneAndUpdate.mock.calls[0]
    expect(filter).toEqual({ companyId: new Types.ObjectId(IDS.companyA) })
    expect(options).toMatchObject({ upsert: true })
    expect(update.$set).toMatchObject({
      accessToken: { v: 1, data: `enc:${TOKEN}` },
      appSecret: { v: 1, data: `enc:${APP_SECRET}` },
      twoStepPin: { v: 1, data: `enc:${PIN}` },
      situacao: 'conectada',
      cloudApiRegistration: expect.objectContaining({ outcome: 'registered' }),
    })
    expect(mocks.registerPhoneNumber).toHaveBeenCalledWith('222', TOKEN, PIN)
    expect(mocks.updateMany).toHaveBeenCalledWith({ phoneNumberId: '222', _id: { $ne: SAVED_ID } }, { $set: { twoStepPin: { v: 1, data: `enc:${PIN}` } } })

    expect(mocks.recordAudit).toHaveBeenCalledTimes(1)
    const audit = mocks.recordAudit.mock.calls[0][0]
    expect(audit).toMatchObject({ companyId: IDS.companyA, entidade: 'NumeroWhatsApp', acao: 'CRIAR' })
    const auditJson = JSON.stringify(audit)
    for (const secret of [TOKEN, APP_SECRET, PIN]) expect(auditJson).not.toContain(secret)

    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'whatsapp-number-updated', { acao: 'cadastrado' })
    expect(mocks.invalidate).toHaveBeenCalled()

    const dtoJson = JSON.stringify(dto)
    for (const secret of [TOKEN, APP_SECRET, PIN]) expect(dtoJson).not.toContain(secret)
    expect(dto).toMatchObject({ accessTokenConfigurado: true, appSecretConfigurado: true, cloudApiRegistration: expect.objectContaining({ outcome: 'registered', twoStepPinStored: true }) })
  })

  it('atualização sem segredos novos mantém os atuais e audita ATUALIZAR', async () => {
    mocks.existing = existingDoc()
    await saveCompanyNumber(companyCtx(['admin']), form({ accessToken: '', appSecret: '' }))
    expect(mocks.checkToken).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'token-antigo', appSecret: 'secret-antigo' }))
    expect(mocks.findOneAndUpdate.mock.calls[0][1].$set).toMatchObject({ accessToken: { v: 1, data: 'enc:token-antigo' } })
    const audit = mocks.recordAudit.mock.calls[0][0]
    expect(audit.acao).toBe('ATUALIZAR')
    expect(audit.depois).toMatchObject({ tokenAlterado: false, appSecretAlterado: false, troca: false })
    expect(JSON.stringify(audit)).not.toContain('token-antigo')
  })

  it('troca confirmada grava o novo número', async () => {
    mocks.existing = existingDoc()
    await saveCompanyNumber(companyCtx(['admin']), form({ phoneNumberId: '777', confirmarTroca: true }))
    expect(mocks.findOneAndUpdate.mock.calls[0][1].$set).toMatchObject({ phoneNumberId: '777' })
    expect(mocks.recordAudit.mock.calls[0][0].depois).toMatchObject({ troca: true })
  })

  it('já CLOUD_API sem PIN informado nem conhecido → already_registered com aviso, sem /register', async () => {
    mocks.readNumberSnapshot.mockResolvedValue({ ok: true, snapshot: { ...SNAPSHOT, platformType: 'CLOUD_API' } })
    const dto = await saveCompanyNumber(companyCtx(['admin']), form())
    expect(mocks.registerPhoneNumber).not.toHaveBeenCalled()
    const $set = mocks.findOneAndUpdate.mock.calls[0][1].$set
    expect($set.twoStepPin).toBeNull()
    expect($set.cloudApiRegistration).toMatchObject({ outcome: 'already_registered', warning: expect.stringContaining('PIN') })
    expect(dto.cloudApiRegistration).toMatchObject({ outcome: 'already_registered', twoStepPinStored: false })
  })

  it('já CLOUD_API com PIN conhecido de outro cadastro do mesmo número → guarda esse PIN sem aviso', async () => {
    mocks.readNumberSnapshot.mockResolvedValue({ ok: true, snapshot: { ...SNAPSHOT, platformType: 'CLOUD_API' } })
    mocks.others = [{ twoStepPin: { v: 1, data: 'ruim' } }, { twoStepPin: { v: 1, data: 'enc:135790' } }]
    await saveCompanyNumber(companyCtx(['admin']), form())
    const $set = mocks.findOneAndUpdate.mock.calls[0][1].$set
    expect($set.twoStepPin).toEqual({ v: 1, data: 'enc:135790' })
    expect($set.cloudApiRegistration).toMatchObject({ outcome: 'already_registered', warning: null })
    expect(mocks.updateMany).not.toHaveBeenCalled()
  })

  it('PIN gerado recusado (133005) → registered_externally com aviso e sem PIN', async () => {
    mocks.registerPhoneNumber.mockResolvedValue({ ok: false, code: 'TWO_STEP_PIN_MISMATCH', reason: 'PIN não confere', field: 'twoStepPin', retryable: false })
    await saveCompanyNumber(companyCtx(['admin']), form())
    expect(mocks.registerPhoneNumber.mock.calls[0][2]).toMatch(/^\d{6}$/)
    const $set = mocks.findOneAndUpdate.mock.calls[0][1].$set
    expect($set.twoStepPin).toBeNull()
    expect($set.cloudApiRegistration).toMatchObject({ outcome: 'registered_externally', registeredAt: null, warning: expect.stringContaining('duas etapas') })
    expect(mocks.updateMany).not.toHaveBeenCalled()
  })

  it('PIN informado recusado (133005) → 422 no campo twoStepPin, nada gravado', async () => {
    mocks.registerPhoneNumber.mockResolvedValue({ ok: false, code: 'TWO_STEP_PIN_MISMATCH', reason: 'PIN não confere', field: 'twoStepPin', retryable: false })
    const error = await domainError(saveCompanyNumber(companyCtx(['admin']), form({ twoStepPin: PIN })))
    expect(error.status).toBe(422)
    expect(error.details).toEqual({ fieldErrors: [{ field: 'twoStepPin', reason: 'PIN não confere' }] })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })
})

describe('toNumberDto', () => {
  it('nunca expõe os segredos, só se estão configurados', () => {
    const dto = toNumberDto(existingDoc({ twoStepPin: { v: 1, data: 'enc:111111' }, cloudApiRegistration: { outcome: 'registered', checkedAt: new Date(), registeredAt: new Date() } }) as never)
    const json = JSON.stringify(dto)
    expect(json).not.toContain('token-antigo')
    expect(json).not.toContain('secret-antigo')
    expect(json).not.toContain('111111')
    expect(dto).not.toHaveProperty('accessToken')
    expect(dto).not.toHaveProperty('appSecret')
    expect(dto).not.toHaveProperty('twoStepPin')
    expect(dto).toMatchObject({ accessTokenConfigurado: true, appSecretConfigurado: true, cloudApiRegistration: { twoStepPinStored: true } })
  })
})

describe('removeCompanyNumber', () => {
  it('remove, audita EXCLUIR, falha as campanhas pendentes e publica', async () => {
    const doc = existingDoc()
    mocks.existing = doc
    await removeCompanyNumber(companyCtx(['admin']))
    expect(mocks.deleteOne).toHaveBeenCalledWith({ _id: doc._id, companyId: new Types.ObjectId(IDS.companyA) })
    expect(mocks.invalidate).toHaveBeenCalled()
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'EXCLUIR', entidade: 'NumeroWhatsApp', entidadeId: String(doc._id) }))
    expect(JSON.stringify(mocks.recordAudit.mock.calls[0][0])).not.toContain('token-antigo')
    expect(mocks.failPending).toHaveBeenCalledWith(IDS.companyA)
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'whatsapp-number-updated', { acao: 'removido' })
  })

  it('sem número → 404; sem permissão → 403', async () => {
    expect((await domainError(removeCompanyNumber(companyCtx(['admin'])))).status).toBe(404)
    expect((await domainError(removeCompanyNumber(companyCtx(['vendedor'])))).status).toBe(403)
    expect(mocks.deleteOne).not.toHaveBeenCalled()
  })
})
