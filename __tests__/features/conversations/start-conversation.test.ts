import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  conversation: null as Record<string, unknown> | null,
  contact: null as Record<string, unknown> | null,
  visible: vi.fn(async () => true),
  take: vi.fn(),
  messageCreate: vi.fn(),
  sendOutbound: vi.fn(),
  findSendable: vi.fn(),
  number: { id: 'abababababababababababab', ativo: true } as Record<string, unknown> | 'inactive' | null,
  conversationFilter: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(typeof value === 'function' ? (value as () => unknown)() : value) }
  return query
}

vi.mock('@/lib/db/models/WhatsAppWebInstance', async () => (await import('../../helpers/whatsapp-web')).noWebInstancesMock())
vi.mock('@/features/whatsapp/costs/spend-guard', () => ({ assertSpendAllows: vi.fn(async () => undefined), checkSpendGuard: vi.fn(async () => ({ allowed: true })) }))
vi.mock('@/features/clients/services/client-contact', () => ({ touchClientContact: vi.fn(async () => undefined) }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map([['888888888888888888888888', 'Carla Lima']])) }))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: mocks.sendOutbound, WHATSAPP_NOT_CONFIGURED: 'WHATSAPP_NOT_CONFIGURED' }))
vi.mock('@/features/conversations/services/template-service', () => ({ findSendableTemplate: mocks.findSendable }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishConversationUpdated: vi.fn(), publishToConversation: vi.fn(), publishConversationOwnership: vi.fn(), recordConversationEvent: vi.fn() }))
vi.mock('@/features/conversations/services/conversation-service', () => ({ takeConversation: mocks.take }))
vi.mock('@/features/conversations/services/conversation-access', () => ({
  findScopedConversation: vi.fn(async () => mocks.conversation),
  canAccessConversation: mocks.visible,
}))
vi.mock('@/features/whatsapp/numbers/credentials', async () => (await import('../../helpers/whatsapp-numbers')).numberCredentialsMock(() => mocks.number as never))
// Número da conversa ativo (ZC-37): o bloqueio por número tem teste próprio em conversations.test.ts.
vi.mock('@/features/conversations/services/conversation-number', () => ({ assertConversationNumberUsable: vi.fn(async () => undefined) }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: { findOne: (filter: unknown) => (mocks.conversationFilter(filter), chain(() => mocks.conversation)), findById: () => chain(() => mocks.conversation), findOneAndUpdate: () => chain(() => mocks.conversation), updateOne: vi.fn() },
}))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: () => chain(() => mocks.contact) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { exists: vi.fn(async () => null), findOne: () => chain({ _id: 'f0000000000000000000000f', filialId: '111111111111111111111111' }) } }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    create: mocks.messageCreate,
    updateOne: vi.fn(),
    findOne: () => chain(null),
    findOneAndUpdate: (_f: unknown, update: { $set: Record<string, unknown> }) => chain({ _id: 'e0000000000000000000000e', direcao: 'saida', autor: 'usuario', tipo: 'template', conteudo: {}, enviadaEm: new Date(), ...update.$set }),
  },
}))

import { sendMessage, startConversation } from '@/features/conversations/services/send-service'
import { companyCtx, IDS } from '../../helpers/auth'

const CONTACT = 'd0000000000000000000000d'
const CONV = 'c0000000000000000000000c'
const OTHER = '888888888888888888888888'
const fields = { templateId: 't1', templateName: 'boas_vindas', language: 'pt_BR', parametros: { '1': 'João' } }

/** Contexto do gerente sem `conversations.take` (e, opcionalmente, sem o Bolsão). */
function ctxWithout(...keys: string[]) {
  const ctx = companyCtx(['gerente'])
  return { ...ctx, can: (key: string) => !keys.includes(key) && ctx.can(key as never) } as typeof ctx
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.visible.mockResolvedValue(true)
  mocks.number = { id: 'abababababababababababab', ativo: true }
  mocks.contact = { _id: CONTACT, companyId: IDS.companyA, clientId: 'f0000000000000000000000f', celular: '5541999990000', whatsappValido: true, optOutEm: null }
  mocks.conversation = { _id: CONV, companyId: IDS.companyA, contactId: CONTACT, clientId: 'f0000000000000000000000f', filialId: IDS.branch1, responsavelId: null, bolsaoDesde: null, janelaExpiraEm: null, naoLidas: [], whatsappNumberId: 'abababababababababababab' }
  mocks.findSendable.mockResolvedValue({ templateId: 't1', name: 'boas_vindas', language: 'pt_BR', category: 'MARKETING', header: null, body: 'Oi {{1}}', bodyExamples: ['Ana'], footer: null, buttons: [], suportado: true, motivo: null })
  mocks.messageCreate.mockImplementation(async (doc: Record<string, unknown>) => ({ toObject: () => ({ ...doc, _id: 'e0000000000000000000000e' }) }))
  mocks.sendOutbound.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.T' })
})

describe('iniciar conversa por template', () => {
  it('quem inicia assume a conversa, mesmo sem conversations.take', async () => {
    const result = await startConversation(ctxWithout('conversations.take'), CONTACT, fields)
    expect(result.conversationId).toBe(CONV)
    expect(mocks.take).toHaveBeenCalledWith(expect.anything(), CONV)
    expect(mocks.sendOutbound).toHaveBeenCalledTimes(1)
  })

  it('ZC-37: a conversa é a do contato NO número escolhido; número desativado ou de outra empresa recusa antes de enviar', async () => {
    const NUMBER = 'abababababababababababab'
    await startConversation(companyCtx(['gerente']), CONTACT, fields, NUMBER)
    expect(mocks.conversationFilter).toHaveBeenCalledWith(expect.objectContaining({ contactId: expect.anything(), whatsappNumberId: expect.objectContaining({}) }))
    expect(String(mocks.conversationFilter.mock.calls[0]![0].whatsappNumberId)).toBe(NUMBER)
    mocks.sendOutbound.mockClear()
    await expect(startConversation(companyCtx(['gerente']), CONTACT, fields, 'cdcdcdcdcdcdcdcdcdcdcdcd')).rejects.toMatchObject({ status: 404 })
    mocks.number = 'inactive'
    await expect(startConversation(companyCtx(['gerente']), CONTACT, fields, NUMBER)).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_NUMBER_INACTIVE' })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('template dentro da conversa (sem ser início) continua exigindo conversations.take (regressão)', async () => {
    await expect(sendMessage(ctxWithout('conversations.take'), CONV, { tipo: 'template', ...fields })).rejects.toMatchObject({ status: 403, code: 'TAKE_REQUIRED' })
    expect(mocks.take).not.toHaveBeenCalled()
  })

  it('conversa com outro atendente: 409 com o nome e a conversa quando visível, sem enviar', async () => {
    mocks.conversation = { ...mocks.conversation!, responsavelId: OTHER }
    await expect(startConversation(companyCtx(['gerente']), CONTACT, fields)).rejects.toMatchObject({
      status: 409,
      code: 'BLOCKED_ASSUMIDA_OUTRO',
      message: 'Este contato já está em atendimento com Carla Lima',
      details: { conversationId: CONV, responsavelNome: 'Carla Lima' },
    })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('conversa de outra carteira (fora do escopo): 409 genérico, sem revelar quem atende', async () => {
    mocks.conversation = { ...mocks.conversation!, responsavelId: OTHER }
    mocks.visible.mockResolvedValue(false)
    const error = await startConversation(companyCtx(['gerente']), CONTACT, fields).catch((e: unknown) => e)
    expect(error).toMatchObject({ status: 409, code: 'BLOCKED_ASSUMIDA_OUTRO', message: 'Este contato já está em atendimento por outra pessoa' })
    expect((error as { details?: unknown }).details).toBeUndefined()
  })

  it('conversa no Bolsão sem conversations.bolsao → 403; opt-out → BLOCKED_OPT_OUT', async () => {
    mocks.conversation = { ...mocks.conversation!, bolsaoDesde: new Date() }
    await expect(startConversation(ctxWithout('conversations.bolsao'), CONTACT, fields)).rejects.toMatchObject({ status: 403, code: 'BOLSAO_FORBIDDEN' })
    mocks.contact = { ...mocks.contact!, optOutEm: new Date() }
    await expect(startConversation(companyCtx(['gerente']), CONTACT, fields)).rejects.toMatchObject({ status: 409, code: 'BLOCKED_OPT_OUT' })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })
})
