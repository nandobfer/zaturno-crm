import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { companyCtx, IDS } from '../../../helpers/auth'

/**
 * Instâncias de WhatsApp Web (ZC-47): criação com a configuração fixa e o webhook com segredo próprio, falha do webhook
 * que mantém a instância, servidor fora do ar (503 neutro), limite do plano (criar e reativar), celular repetido e
 * exclusão lógica. Só a Evolution, o plano e o banco são simulados.
 */

type Doc = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const same = (a: unknown, b: unknown) => String(a) === String(b)
function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([key, value]) => {
    if (value && typeof value === 'object' && !(value instanceof Types.ObjectId) && '$ne' in value) return value.$ne === null ? doc[key] != null : !same(doc[key], value.$ne)
    if (value === null) return doc[key] == null
    return same(doc[key], value)
  })
}
const q = <T,>(value: () => T) => {
  const query = { select: () => query, sort: () => query, lean: async () => value() }
  return query
}

const mocks = vi.hoisted(() => ({
  docs: [] as Doc[],
  metas: [] as Doc[],
  evolution: {} as Record<string, ReturnType<typeof vi.fn>>,
  target: vi.fn(),
  assertCanAdd: vi.fn(),
  slot: vi.fn(),
  audit: vi.fn(),
  publish: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/crypto/secretBox', () => ({ isSecretBoxConfigured: () => true, encryptSecret: (value: string) => ({ cifrado: `enc(${value})` }), decryptSecret: (box: { cifrado: string }) => box.cifrado.slice(4, -1) }))
vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: async () => ({ serverUrl: 'https://evo.local', apiKey: 'CHAVE', webhookBaseUrl: '' }) }))
vi.mock('@/lib/http/app-base-url', () => ({ appBaseUrl: (origin: string) => origin }))
vi.mock('@/features/whatsapp/realtime', () => ({ publishWhatsAppEvent: mocks.publish }))
vi.mock('@/features/whatsapp/evolution/server/availability', () => ({ isWhatsAppWebAvailable: async () => true }))
vi.mock('@/features/company-plan/services/plan-limits', () => ({ assertCanAdd: mocks.assertCanAdd, notifyTotalChanged: vi.fn(), getTotalFeatureUsage: vi.fn() }))
vi.mock('@/features/company-plan/services/plan-slot', () => ({ withTotalPlanSlot: async (...args: unknown[]) => (await mocks.slot(...args), (args[3] as (s?: unknown) => unknown)(undefined)) }))
vi.mock('@/lib/db/models/User', () => ({ User: { find: () => q(() => []) } }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { find: (filter: Doc) => q(() => mocks.metas.filter((doc) => same(doc.companyId, filter.companyId))) } }))
vi.mock('@/lib/db/models/WhatsAppWebInstance', () => ({
  WhatsAppWebInstance: {
    create: async ([doc]: Doc[]) => {
      const stored = { createdAt: new Date(), confirmacaoLeitura: 'nao_enviar', digitando: false, respostaCelular: { modo: 'passar_vendedor', minutos: 30 }, criaLeads: true, removidaEm: null, qr: null, ...doc }
      mocks.docs.push(stored)
      return [{ toObject: () => ({ ...stored }) }]
    },
    findOne: (filter: Doc) => q(() => mocks.docs.find((doc) => matches(doc, filter)) ?? null),
    findById: (id: unknown) => q(() => mocks.docs.find((doc) => same(doc._id, id)) ?? null),
    find: (filter: Doc) => q(() => mocks.docs.filter((doc) => matches(doc, filter))),
    updateOne: async (filter: Doc, update: { $set: Doc }) => {
      const doc = mocks.docs.find((item) => matches(item, filter))
      if (doc) Object.assign(doc, update.$set)
      return { modifiedCount: doc ? 1 : 0 }
    },
    deleteOne: async (filter: Doc) => {
      mocks.docs = mocks.docs.filter((doc) => !matches(doc, filter))
    },
  },
}))
vi.mock('@/features/whatsapp/evolution/server/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/whatsapp/evolution/server/client')>()
  return { ...actual, evolution: mocks.evolution, evolutionTarget: mocks.target }
})

import { applyConnectionUpdate, createInstance, deleteInstance, setInstanceActive } from '@/features/whatsapp/evolution/server/instances'
import { EvolutionError } from '@/features/whatsapp/evolution/server/client'
import { DomainError } from '@/lib/auth/company-route'
import { WHATSAPP_WEB_INSTANCE_SETTINGS } from '@/features/whatsapp/evolution/constants'

const ORIGIN = 'https://crm.zaturno.local'
const ctx = () => companyCtx(['admin'])

beforeEach(() => {
  vi.clearAllMocks()
  mocks.docs = []
  mocks.metas = []
  mocks.target.mockResolvedValue({ baseUrl: 'https://evo.local', apiKey: 'CHAVE' })
  mocks.assertCanAdd.mockResolvedValue(undefined)
  mocks.slot.mockResolvedValue(undefined)
  for (const name of ['createInstance', 'setSettings', 'setWebhook', 'logout', 'deleteInstance', 'fetchProfile', 'restart', 'connect']) mocks.evolution[name] = vi.fn(async () => ({}))
  mocks.evolution.fetchProfile!.mockResolvedValue({ name: 'Loja', picture: null })
})

describe('criar instância', () => {
  it('cria com a configuração fixa e registra o webhook com o segredo da instância; nada de segredo na resposta ou na auditoria', async () => {
    const result = await createInstance(ctx(), { rotulo: 'Comercial' }, ORIGIN)
    const doc = mocks.docs[0]!
    expect(doc.evolutionName).toBe(`zt_${String(doc._id)}`)
    expect(mocks.evolution.createInstance).toHaveBeenCalledWith(doc.evolutionName, WHATSAPP_WEB_INSTANCE_SETTINGS)
    const secret = doc.webhookSecret.cifrado.slice(4, -1)
    expect(secret.length).toBeGreaterThan(20)
    expect(mocks.evolution.setWebhook).toHaveBeenCalledWith(doc.evolutionName, {
      url: `${ORIGIN}/api/webhooks/whatsapp-web/${String(doc._id)}`,
      events: ['CONNECTION_UPDATE', 'QRCODE_UPDATED', 'MESSAGES_UPSERT', 'MESSAGES_UPDATE'],
      headers: { 'x-zaturno-webhook-secret': secret },
    })
    expect(result.webhook).toEqual({ ok: true, erro: null })
    expect(result.instance).toMatchObject({ rotulo: 'Comercial', ativo: true, state: 'disconnected', webhook: { registrado: true, erro: null } })
    expect(JSON.stringify(result)).not.toContain(secret)
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain(secret)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'InstanciaWhatsAppWeb', acao: 'CRIAR', companyId: IDS.companyA }))
  })

  it('falha no registro do webhook mantém a instância criada, com o erro para "Tentar novamente"', async () => {
    mocks.evolution.setWebhook!.mockRejectedValue(new EvolutionError('HTTP 500', 500, 'UPSTREAM'))
    const result = await createInstance(ctx(), { rotulo: 'Comercial' }, ORIGIN)
    expect(mocks.docs).toHaveLength(1)
    expect(result.webhook).toEqual({ ok: false, erro: 'Não foi possível registrar o recebimento de mensagens desta instância.' })
    expect(result.instance.webhook).toEqual({ registrado: false, erro: 'Não foi possível registrar o recebimento de mensagens desta instância.' })
  })

  it('WhatsApp Web não configurado ou fora do ar: 503 com a mensagem neutra, sem instância gravada', async () => {
    mocks.target.mockRejectedValue(new EvolutionError('Configure o endereço', null, 'NOT_CONFIGURED'))
    await expect(createInstance(ctx(), { rotulo: 'A' }, ORIGIN)).rejects.toMatchObject({ status: 503, code: 'WHATSAPP_WEB_UNAVAILABLE', message: 'O WhatsApp Web não está disponível no momento. Fale com o suporte.' })
    mocks.target.mockResolvedValue({ baseUrl: 'https://evo.local', apiKey: 'CHAVE' })
    mocks.evolution.createInstance!.mockRejectedValue(new EvolutionError('fora', null, 'UNREACHABLE'))
    await expect(createInstance(ctx(), { rotulo: 'A' }, ORIGIN)).rejects.toMatchObject({ status: 503, code: 'WHATSAPP_WEB_UNAVAILABLE' })
    expect(mocks.docs).toEqual([])
  })

  it('limite do plano: criar no teto é recusado com 409 PLAN_LIMIT_REACHED, sem tocar na Evolution', async () => {
    mocks.assertCanAdd.mockRejectedValue(new DomainError(409, 'Seu plano permite até 1 instâncias de WhatsApp Web.', 'PLAN_LIMIT_REACHED'))
    await expect(createInstance(ctx(), { rotulo: 'A' }, ORIGIN)).rejects.toMatchObject({ status: 409, code: 'PLAN_LIMIT_REACHED' })
    expect(mocks.assertCanAdd).toHaveBeenCalledWith(IDS.companyA, 'instancias_whatsapp_web')
    expect(mocks.evolution.createInstance).not.toHaveBeenCalled()
    expect(mocks.docs).toEqual([])
  })

  it('sem settings.whatsapp.edit (R3): 403', async () => {
    await expect(createInstance(companyCtx([]), { rotulo: 'A' }, ORIGIN)).rejects.toMatchObject({ status: 403 })
  })
})

describe('ativar, conflito e excluir', () => {
  const seed = (over: Doc = {}) => {
    const doc = { _id: new Types.ObjectId(), companyId: new Types.ObjectId(IDS.companyA), rotulo: 'Loja', evolutionName: 'zt_1', ativo: true, removidaEm: null, state: 'close', webhookSecret: { cifrado: 'enc(s3cr3t)' }, createdAt: new Date(), qr: null, ...over }
    mocks.docs.push(doc)
    return doc
  }

  it('reativar passa pela trava do plano (409 no teto); desativar não passa e libera a vaga', async () => {
    const doc = seed({ ativo: false })
    mocks.slot.mockRejectedValueOnce(new DomainError(409, 'Limite', 'PLAN_LIMIT_REACHED'))
    await expect(setInstanceActive(ctx(), String(doc._id), true)).rejects.toMatchObject({ status: 409, code: 'PLAN_LIMIT_REACHED' })
    expect(doc.ativo).toBe(false)
    await setInstanceActive(ctx(), String(doc._id), true)
    expect(doc.ativo).toBe(true)
    expect(mocks.slot).toHaveBeenLastCalledWith(IDS.companyA, 'instancias_whatsapp_web', 'whatsapp_web_instance_plan_locks', expect.any(Function))
    mocks.slot.mockClear()
    await setInstanceActive(ctx(), String(doc._id), false)
    expect(doc.ativo).toBe(false)
    expect(mocks.slot).not.toHaveBeenCalled()
  })

  it('sem settings.whatsapp.select (R3): 403 no interruptor', async () => {
    const doc = seed()
    await expect(setInstanceActive(companyCtx(['vendedor']), String(doc._id), false)).rejects.toMatchObject({ status: 403 })
  })

  it('celular já conectado em outra instância ou cadastrado na Meta: desconecta e grava o conflito', async () => {
    seed({ rotulo: 'Comercial', numero: '5531999990000' })
    const doc = seed({ rotulo: 'Nova', evolutionName: 'zt_2' })
    await applyConnectionUpdate(doc as never, { state: 'open', ownerJid: '5531999990000@s.whatsapp.net', profileName: null, profilePictureUrl: null })
    expect(mocks.evolution.logout).toHaveBeenCalledWith('zt_2')
    expect(doc).toMatchObject({ state: 'close', numero: null, conflito: { motivo: 'Este celular já está conectado na instância «Comercial» da empresa.' } })
    const other = seed({ rotulo: 'Outra', evolutionName: 'zt_3' })
    mocks.metas = [{ companyId: new Types.ObjectId(IDS.companyA), displayPhoneNumber: '+55 41 99999-1111' }]
    await applyConnectionUpdate(other as never, { state: 'open', ownerJid: '5541999991111@s.whatsapp.net', profileName: null, profilePictureUrl: null })
    expect(other.conflito).toMatchObject({ motivo: 'Este número já está cadastrado na Meta API desta empresa.' })
  })

  it('celular sem repetição conecta e grava o número', async () => {
    const doc = seed()
    await applyConnectionUpdate(doc as never, { state: 'open', ownerJid: '5531988887777@s.whatsapp.net', profileName: 'Ana', profilePictureUrl: null })
    expect(doc).toMatchObject({ state: 'open', numero: '5531988887777', conflito: null })
    expect(mocks.evolution.logout).not.toHaveBeenCalled()
  })

  it('excluir é lógico: sai da Evolution, perde o segredo e fica guardada com removidaEm; outra empresa = 404', async () => {
    const doc = seed()
    await deleteInstance(ctx(), String(doc._id))
    expect(mocks.evolution.deleteInstance).toHaveBeenCalledWith('zt_1')
    expect(mocks.docs).toHaveLength(1)
    expect(doc).toMatchObject({ ativo: false, webhookSecret: null, removidaEm: expect.any(Date) })
    expect(mocks.audit).toHaveBeenLastCalledWith(expect.objectContaining({ acao: 'EXCLUIR' }))
    await expect(deleteInstance(ctx(), String(doc._id))).rejects.toMatchObject({ status: 404 })
    const foreign = seed({ companyId: new Types.ObjectId(IDS.companyB) })
    await expect(deleteInstance(ctx(), String(foreign._id))).rejects.toMatchObject({ status: 404 })
  })
})
