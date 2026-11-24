import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { planLimitsMock } from '../../../helpers/plan-limits'

const mocks = vi.hoisted(() => ({
  existing: null as Record<string, unknown> | null,
  list: [] as Array<Record<string, unknown>>,
  others: [] as Array<Record<string, unknown>>,
  duplicate: false,
  count: 2,
  create: vi.fn(),
  findOneAndUpdate: vi.fn(),
  updateMany: vi.fn(),
  deleteOne: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
  invalidate: vi.fn(),
  failPending: vi.fn(),
  link: vi.fn(),
  checkToken: vi.fn(),
  readNumberSnapshot: vi.fn(),
  phoneNumberBelongsToWaba: vi.fn(),
  subscribeApp: vi.fn(),
  registerPhoneNumber: vi.fn(),
  boxConfigured: true,
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('mongoose', async (original) => {
  const actual = await original<typeof import('mongoose')>()
  const collection = () => ({ updateOne: vi.fn(async () => ({ matchedCount: 1 })) })
  // Simula o retry do driver em conflito de escrita: a segunda transação relê após a primeira.
  let queue: Promise<unknown> = Promise.resolve()
  const session = { withTransaction: <T,>(work: () => Promise<T>) => {
    const result = queue.then(work)
    queue = result.catch(() => undefined)
    return result
  } }
  const getClient = () => ({ withSession: <T,>(work: (value: typeof session) => Promise<T>) => work(session) })
  return { ...actual, default: { ...actual.default, connection: { db: { collection }, getClient } } }
})
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/whatsapp/realtime', () => ({ publishWhatsAppEvent: mocks.publish }))
vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/lib/crypto/secretBox', () => ({
  isSecretBoxConfigured: () => mocks.boxConfigured,
  encryptSecret: (plain: string) => ({ v: 1, data: `enc:${plain}` }),
  decryptSecret: (box: { data: string }) => {
    if (!box.data.startsWith('enc:')) throw new Error('indecifrável')
    return box.data.slice(4)
  },
}))
vi.mock('@/features/whatsapp/meta/app-secret-index', () => ({ invalidateAppSecretIndex: mocks.invalidate }))
vi.mock('@/features/campaigns/dispatch/number-removed', () => ({ failPendingCampaignsOfNumber: mocks.failPending }))
vi.mock('@/features/whatsapp/numbers/link-number', () => ({ linkUnassignedToNumber: mocks.link }))
vi.mock('@/features/whatsapp/meta/account-validation', () => ({
  checkToken: mocks.checkToken,
  readNumberSnapshot: mocks.readNumberSnapshot,
  phoneNumberBelongsToWaba: mocks.phoneNumberBelongsToWaba,
  subscribeApp: mocks.subscribeApp,
  registerPhoneNumber: mocks.registerPhoneNumber,
}))
vi.mock('@/lib/db/models/WhatsAppNumber', () => {
  // Número da empresa só sai para a MESMA empresa (de outra empresa = não encontrado).
  const ownDoc = (filter: { companyId?: unknown }) => (mocks.existing && String(filter.companyId) === String(mocks.existing.companyId) ? mocks.existing : null)
  const chain = (value: () => unknown) => {
    const query = { sort: () => query, select: () => query, lean: async () => value() }
    return query
  }
  return {
    WhatsAppNumber: {
      findOne: (filter: { companyId?: unknown }) => ({ lean: async () => ownDoc(filter) }),
      find: (filter: { phoneNumberId?: string }) => chain(() => (filter.phoneNumberId ? mocks.others : mocks.list)),
      exists: async () => mocks.duplicate,
      countDocuments: async () => mocks.count,
      create: async ([doc]: Array<Record<string, unknown>>) => {
        mocks.create(doc)
        return [{ toObject: () => ({ _id: SAVED_ID, ...doc }) }]
      },
      findOneAndUpdate: (filter: unknown, update: { $set: Record<string, unknown> }, options: unknown) => {
        mocks.findOneAndUpdate(filter, update, options)
        return { lean: async () => ({ ...(mocks.existing ?? {}), ...update.$set }) }
      },
      updateMany: mocks.updateMany,
      deleteOne: mocks.deleteOne,
    },
  }
})

import {
  createCompanyNumber,
  listCompanyNumbers,
  orderedNumbers,
  removeCompanyNumber,
  setCompanyNumberActive,
  toNumberDto,
  updateCompanyNumber,
} from '@/features/whatsapp/numbers/number-service'
import { assertCanAdd, PlanLimitError } from '@/features/company-plan/services/plan-limits'
import { DomainError } from '@/lib/auth/company-route'
import { companyCtx, IDS } from '../../../helpers/auth'

const SAVED_ID = new Types.ObjectId()
const TOKEN = 'EAAG-token-super-secreto'
const APP_SECRET = 'app-secret-super-secreto'
const PIN = '246810'
const SNAPSHOT = { displayPhoneNumber: '+55 41 4000-0000', verifiedName: 'Acme', platformType: 'NOT_APPLICABLE', qualidade: 'GREEN', limiteTier: 'TIER_1K', limiteFonte: 'numero', podeEnviar: true, situacao: 'conectada', situacaoMotivo: null }
const form = (overrides: Record<string, unknown> = {}) => ({ wabaId: '111', phoneNumberId: '222', appId: '333', accessToken: TOKEN, appSecret: APP_SECRET, twoStepPin: '', rotulo: '', ...overrides })
const existingDoc = (overrides: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId(),
  companyId: new Types.ObjectId(IDS.companyA),
  ativo: true,
  rotulo: null,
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
  mocks.list = []
  mocks.others = []
  mocks.duplicate = false
  mocks.count = 2
  mocks.boxConfigured = true
  mocks.checkToken.mockResolvedValue(true)
  mocks.readNumberSnapshot.mockResolvedValue({ ok: true, snapshot: SNAPSHOT })
  mocks.phoneNumberBelongsToWaba.mockResolvedValue(true)
  mocks.subscribeApp.mockResolvedValue(true)
  mocks.registerPhoneNumber.mockResolvedValue(true)
})

describe('createCompanyNumber (cadastrar mais um número)', () => {
  it('sem settings.whatsapp.edit → 403 sem tocar na Meta', async () => {
    const error = await domainError(createCompanyNumber(companyCtx(['vendedor']), form()))
    expect(error.status).toBe(403)
    expect(mocks.checkToken).not.toHaveBeenCalled()
  })

  it('cadastro sem token ou sem App Secret → 422 apontando o campo', async () => {
    const noToken = await domainError(createCompanyNumber(companyCtx(['admin']), form({ accessToken: '' })))
    expect(noToken.status).toBe(422)
    expect(noToken.details).toEqual({ fieldErrors: [{ field: 'accessToken', reason: 'Token de acesso: obrigatório' }] })
    const noSecret = await domainError(createCompanyNumber(companyCtx(['admin']), form({ appSecret: '' })))
    expect(noSecret.details).toEqual({ fieldErrors: [{ field: 'appSecret', reason: 'App Secret: obrigatório' }] })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('o mesmo Phone ID já cadastrado na empresa → 409 NUMBER_ALREADY_REGISTERED, sem tocar na Meta', async () => {
    mocks.duplicate = true
    const error = await domainError(createCompanyNumber(companyCtx(['admin']), form()))
    expect(error).toMatchObject({ status: 409, code: 'NUMBER_ALREADY_REGISTERED', message: 'Este número já está cadastrado na empresa.' })
    expect(mocks.checkToken).not.toHaveBeenCalled()
  })

  it('acima do limite de números do plano → PLAN_LIMIT_REACHED, sem tocar na Meta', async () => {
    vi.mocked(assertCanAdd).mockRejectedValueOnce(new PlanLimitError({ feature: 'numeros_whatsapp', plano: 'Lua', limite: 1, necessario: 1, saldo: 0 }, false))
    await expect(createCompanyNumber(companyCtx(['admin']), form())).rejects.toBeInstanceOf(PlanLimitError)
    expect(assertCanAdd).toHaveBeenCalledWith(IDS.companyA, 'numeros_whatsapp')
    expect(mocks.checkToken).not.toHaveBeenCalled()
  })

  it('validação recusada pela Meta → 422 e nada é gravado', async () => {
    mocks.checkToken.mockResolvedValue({ ok: false, code: 'TOKEN_WRONG_APP', reason: 'Token de outro app', field: 'accessToken', retryable: false })
    const error = await domainError(createCompanyNumber(companyCtx(['admin']), form()))
    expect(error).toMatchObject({ status: 422, code: 'TOKEN_WRONG_APP' })
    mocks.checkToken.mockResolvedValue(true)
    mocks.subscribeApp.mockResolvedValue({ ok: false, code: 'APP_SUBSCRIPTION_FAILED', reason: 'Meta fora', retryable: true })
    expect((await domainError(createCompanyNumber(companyCtx(['admin']), form()))).status).toBe(503)
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('chave de criptografia ausente → 409 sem gravar', async () => {
    mocks.boxConfigured = false
    expect(await domainError(createCompanyNumber(companyCtx(['admin']), form()))).toMatchObject({ status: 409, code: 'ENCRYPTION_KEY_MISSING' })
  })

  it('caminho feliz: nasce ativo com o rótulo, segredos cifrados, audita sem segredos, publica e invalida o índice', async () => {
    const dto = await createCompanyNumber(companyCtx(['admin']), form({ twoStepPin: PIN, rotulo: 'Comercial' }))
    const created = mocks.create.mock.calls[0]![0]
    expect(created).toMatchObject({
      companyId: new Types.ObjectId(IDS.companyA),
      ativo: true,
      rotulo: 'Comercial',
      accessToken: { v: 1, data: `enc:${TOKEN}` },
      appSecret: { v: 1, data: `enc:${APP_SECRET}` },
      twoStepPin: { v: 1, data: `enc:${PIN}` },
      cloudApiRegistration: expect.objectContaining({ outcome: 'registered' }),
    })
    expect(mocks.registerPhoneNumber).toHaveBeenCalledWith('222', TOKEN, PIN)
    expect(mocks.updateMany).toHaveBeenCalledWith({ phoneNumberId: '222', _id: { $ne: SAVED_ID } }, { $set: { twoStepPin: { v: 1, data: `enc:${PIN}` } } })
    const audit = mocks.recordAudit.mock.calls[0]![0]
    expect(audit).toMatchObject({ companyId: IDS.companyA, entidade: 'NumeroWhatsApp', acao: 'CRIAR' })
    for (const secret of [TOKEN, APP_SECRET, PIN]) expect(JSON.stringify(audit)).not.toContain(secret)
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'whatsapp-number-updated', { numberId: String(SAVED_ID), acao: 'cadastrado' })
    expect(mocks.invalidate).toHaveBeenCalled()
    for (const secret of [TOKEN, APP_SECRET, PIN]) expect(JSON.stringify(dto)).not.toContain(secret)
    expect(dto).toMatchObject({ titulo: 'Comercial', ativo: true, accessTokenConfigurado: true, appSecretConfigurado: true })
    // Segundo número: nada a ligar.
    expect(mocks.link).not.toHaveBeenCalled()
  })

  it('primeiro número da empresa: liga a ele as conversas e configurações sem número', async () => {
    mocks.count = 1
    await createCompanyNumber(companyCtx(['admin']), form())
    expect(mocks.link).toHaveBeenCalledWith(new Types.ObjectId(IDS.companyA), SAVED_ID)
  })

  it('já CLOUD_API com PIN conhecido de outro cadastro do mesmo número → guarda esse PIN sem aviso', async () => {
    mocks.readNumberSnapshot.mockResolvedValue({ ok: true, snapshot: { ...SNAPSHOT, platformType: 'CLOUD_API' } })
    mocks.others = [{ twoStepPin: { v: 1, data: 'ruim' } }, { twoStepPin: { v: 1, data: 'enc:135790' } }]
    await createCompanyNumber(companyCtx(['admin']), form())
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ twoStepPin: { v: 1, data: 'enc:135790' }, cloudApiRegistration: expect.objectContaining({ outcome: 'already_registered', warning: null }) })
    expect(mocks.registerPhoneNumber).not.toHaveBeenCalled()
  })

  it('PIN gerado recusado (133005) → registered_externally com aviso e sem PIN', async () => {
    mocks.registerPhoneNumber.mockResolvedValue({ ok: false, code: 'TWO_STEP_PIN_MISMATCH', reason: 'PIN não confere', field: 'twoStepPin', retryable: false })
    await createCompanyNumber(companyCtx(['admin']), form())
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ twoStepPin: null, cloudApiRegistration: expect.objectContaining({ outcome: 'registered_externally', warning: expect.stringContaining('duas etapas') }) })
  })
})

describe('updateCompanyNumber (alterar credenciais, PIN e rótulo)', () => {
  it('número de outra empresa → 404', async () => {
    mocks.existing = existingDoc({ companyId: new Types.ObjectId(IDS.companyB) })
    expect((await domainError(updateCompanyNumber(companyCtx(['admin']), String(mocks.existing._id), form()))).status).toBe(404)
  })

  it('Phone ID e WABA não mudam na alteração (outro número = cadastro novo) → 422 no campo', async () => {
    mocks.existing = existingDoc()
    const phone = await domainError(updateCompanyNumber(companyCtx(['admin']), String(mocks.existing._id), form({ phoneNumberId: '777' })))
    expect(phone).toMatchObject({ status: 422, details: { fieldErrors: [{ field: 'phoneNumberId', reason: expect.stringContaining('cadastre-o') }] } })
    const waba = await domainError(updateCompanyNumber(companyCtx(['admin']), String(mocks.existing._id), form({ wabaId: '999' })))
    expect(waba.details).toEqual({ fieldErrors: [{ field: 'wabaId', reason: expect.stringContaining('não muda') }] })
    expect(mocks.checkToken).not.toHaveBeenCalled()
  })

  it('sem segredos novos mantém os atuais, grava o rótulo e audita ATUALIZAR', async () => {
    mocks.existing = existingDoc()
    await updateCompanyNumber(companyCtx(['admin']), String(mocks.existing._id), form({ accessToken: '', appSecret: '', rotulo: 'Pós-venda' }))
    expect(mocks.checkToken).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'token-antigo', appSecret: 'secret-antigo' }))
    const [filter, update] = mocks.findOneAndUpdate.mock.calls[0]!
    expect(filter).toEqual({ _id: mocks.existing._id, companyId: new Types.ObjectId(IDS.companyA) })
    expect(update.$set).toMatchObject({ rotulo: 'Pós-venda', accessToken: { v: 1, data: 'enc:token-antigo' } })
    const audit = mocks.recordAudit.mock.calls[0]![0]
    expect(audit.acao).toBe('ATUALIZAR')
    expect(audit.depois).toMatchObject({ tokenAlterado: false, appSecretAlterado: false })
    expect(JSON.stringify(audit)).not.toContain('token-antigo')
  })

  it('trocar App ID sem informar o App Secret novo → 422 no campo appSecret', async () => {
    mocks.existing = existingDoc()
    const error = await domainError(updateCompanyNumber(companyCtx(['admin']), String(mocks.existing._id), form({ appId: '999', appSecret: '' })))
    expect(error.details).toEqual({ fieldErrors: [{ field: 'appSecret', reason: 'App Secret: obrigatório ao trocar o App ID' }] })
  })
})

describe('setCompanyNumberActive (interruptor "Ativo")', () => {
  it('duas ativações concorrentes não podem gravar na mesma empresa', async () => {
    mocks.existing = existingDoc({ ativo: false })
    const ctx = companyCtx(['admin'])
    const full = new PlanLimitError({ feature: 'numeros_whatsapp', plano: 'Lua', limite: 1, necessario: 1, saldo: 0 }, false)
    vi.mocked(assertCanAdd).mockImplementationOnce(async () => { throw new Error('operação interrompida') })
    await expect(setCompanyNumberActive(ctx, String(mocks.existing._id), { ativo: true })).rejects.toThrow('operação interrompida')
    vi.mocked(assertCanAdd).mockImplementation(async () => {
      if (mocks.findOneAndUpdate.mock.calls.length) throw full
    })
    const results = await Promise.allSettled([
      setCompanyNumberActive(ctx, String(mocks.existing._id), { ativo: true }),
      setCompanyNumberActive(ctx, String(new Types.ObjectId()), { ativo: true }),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({ reason: full })
    expect(mocks.findOneAndUpdate).toHaveBeenCalledOnce()
    vi.mocked(assertCanAdd).mockResolvedValue(undefined)
  })

  it('exige settings.whatsapp.select (edit não basta)', async () => {
    mocks.existing = existingDoc()
    const ctx = companyCtx(['admin'])
    const noSelect = { ...ctx, can: (key: string) => key !== 'settings.whatsapp.select' && ctx.can(key) }
    expect((await domainError(setCompanyNumberActive(noSelect as never, String(mocks.existing._id), { ativo: false }))).status).toBe(403)
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('desativar: grava, audita ATUALIZAR com ativo antes/depois, falha as campanhas DO número e publica', async () => {
    mocks.existing = existingDoc()
    const id = String(mocks.existing._id)
    const dto = await setCompanyNumberActive(companyCtx(['admin']), id, { ativo: false })
    expect(mocks.findOneAndUpdate.mock.calls[0]![1].$set).toMatchObject({ ativo: false })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'NumeroWhatsApp', acao: 'ATUALIZAR', antes: { ativo: true }, depois: { ativo: false } }))
    expect(mocks.failPending).toHaveBeenCalledWith(IDS.companyA, id, 'desativado')
    expect(mocks.invalidate).toHaveBeenCalled()
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'whatsapp-number-updated', { numberId: id, acao: 'desativado' })
    expect(dto.ativo).toBe(false)
    expect(assertCanAdd).not.toHaveBeenCalled()
  })

  it('reativar confere o limite do plano e não falha nada; mesmo estado não grava', async () => {
    mocks.existing = existingDoc({ ativo: false })
    const id = String(mocks.existing._id)
    await setCompanyNumberActive(companyCtx(['admin']), id, { ativo: true })
    expect(assertCanAdd).toHaveBeenCalledWith(IDS.companyA, 'numeros_whatsapp', 1, { session: expect.anything() })
    expect(mocks.failPending).not.toHaveBeenCalled()
    vi.clearAllMocks()
    mocks.existing = existingDoc({ ativo: true })
    await setCompanyNumberActive(companyCtx(['admin']), String(mocks.existing._id), { ativo: true })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('número de outra empresa → 404', async () => {
    mocks.existing = existingDoc({ companyId: new Types.ObjectId(IDS.companyB) })
    expect((await domainError(setCompanyNumberActive(companyCtx(['admin']), String(mocks.existing._id), { ativo: false }))).status).toBe(404)
  })
})

describe('listagem e DTO', () => {
  it('ativos primeiro, depois os desativados, cada grupo do mais antigo ao mais novo', () => {
    const at = (day: number) => new Date(`2026-11-0${day}T12:00:00Z`)
    const ordered = orderedNumbers([
      { id: 'c', ativo: false, createdAt: at(1) },
      { id: 'b', ativo: true, createdAt: at(3) },
      { id: 'a', ativo: true, createdAt: at(2) },
    ])
    expect(ordered.map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })

  it('a lista da empresa nunca expõe os segredos', async () => {
    mocks.list = [existingDoc({ twoStepPin: { v: 1, data: 'enc:111111' } }), existingDoc({ ativo: false, rotulo: 'Antigo' })]
    const list = await listCompanyNumbers(companyCtx(['admin']))
    expect(list.map((item) => item.ativo)).toEqual([true, false])
    const json = JSON.stringify(list)
    for (const secret of ['token-antigo', 'secret-antigo', '111111']) expect(json).not.toContain(secret)
  })

  it('toNumberDto: só "configurado", nunca o valor; título pelo rótulo, senão nome verificado', () => {
    const dto = toNumberDto(existingDoc({ twoStepPin: { v: 1, data: 'enc:111111' }, cloudApiRegistration: { outcome: 'registered', checkedAt: new Date(), registeredAt: new Date() } }) as never)
    expect(dto).not.toHaveProperty('accessToken')
    expect(dto).not.toHaveProperty('appSecret')
    expect(dto).not.toHaveProperty('twoStepPin')
    expect(dto).toMatchObject({ titulo: 'Acme', accessTokenConfigurado: true, appSecretConfigurado: true, cloudApiRegistration: { twoStepPinStored: true } })
    expect(toNumberDto(existingDoc({ rotulo: 'Comercial' }) as never).titulo).toBe('Comercial')
  })
})

describe('removeCompanyNumber', () => {
  it('remove, audita EXCLUIR, falha as campanhas pendentes DO número e publica', async () => {
    const doc = existingDoc()
    mocks.existing = doc
    await removeCompanyNumber(companyCtx(['admin']), String(doc._id))
    expect(mocks.deleteOne).toHaveBeenCalledWith({ _id: doc._id, companyId: new Types.ObjectId(IDS.companyA) })
    expect(mocks.invalidate).toHaveBeenCalled()
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'EXCLUIR', entidade: 'NumeroWhatsApp', entidadeId: String(doc._id) }))
    expect(JSON.stringify(mocks.recordAudit.mock.calls[0]![0])).not.toContain('token-antigo')
    expect(mocks.failPending).toHaveBeenCalledWith(IDS.companyA, String(doc._id), 'removido')
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'whatsapp-number-updated', { numberId: String(doc._id), acao: 'removido' })
  })

  it('número inexistente ou de outra empresa → 404; sem permissão → 403', async () => {
    const id = String(new Types.ObjectId())
    expect((await domainError(removeCompanyNumber(companyCtx(['admin']), id))).status).toBe(404)
    mocks.existing = existingDoc({ companyId: new Types.ObjectId(IDS.companyB) })
    expect((await domainError(removeCompanyNumber(companyCtx(['admin']), String(mocks.existing._id)))).status).toBe(404)
    expect((await domainError(removeCompanyNumber(companyCtx(['vendedor']), id))).status).toBe(403)
    expect(mocks.deleteOne).not.toHaveBeenCalled()
  })
})
