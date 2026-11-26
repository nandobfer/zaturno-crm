import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/**
 * ZC-51: eco da Meta em coexistência (`smb_message_echoes`). A mensagem enviada pelo app WhatsApp Business entra na
 * conversa de cada empresa como "Enviada pelo celular", sem abrir a janela de 24 h, sem criar lead e sem acionar o
 * agente; conta como resposta humana pelo `onPhoneReply` sem regra de instância (só o switch da empresa decide).
 */

const mocks = vi.hoisted(() => ({
  numbers: [] as Array<Record<string, unknown>>,
  companies: [] as Array<Record<string, unknown>>,
  messageExists: false,
  created: [] as Array<Record<string, unknown>>,
  convUpdates: [] as Array<[unknown, unknown]>,
  route: vi.fn(),
  onPhoneReply: vi.fn(),
  onInboundMessage: vi.fn(),
  handleInboundForAgent: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { find: () => ({ lean: async () => mocks.numbers }) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: () => ({ select: () => ({ lean: async () => mocks.companies }) }) } }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    exists: async () => (mocks.messageExists ? { _id: 'm' } : null),
    create: async (doc: Record<string, unknown>) => (mocks.created.push(doc), { toObject: () => ({ _id: new Types.ObjectId(), ...doc }) }),
  },
}))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    updateOne: async (filter: unknown, update: unknown) => (mocks.convUpdates.push([filter, update]), { modifiedCount: 1 }),
    findById: () => ({ lean: async () => ({ _id: 'conv1', companyId: 'c' }) }),
  },
}))
vi.mock('@/features/whatsapp/inbound/routing', () => ({ routeInboundInCompany: mocks.route }))
vi.mock('@/features/sales-agent/services/session-service', () => ({ onPhoneReply: mocks.onPhoneReply }))
vi.mock('@/features/sales-agent/services/turn-service', () => ({ handleInboundForAgent: mocks.handleInboundForAgent }))
vi.mock('@/features/funnel/services/lead-automation', () => ({ onInboundMessage: mocks.onInboundMessage }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishToConversation: vi.fn(), publishConversationUpdated: vi.fn() }))

import { processEchoEvent } from '@/features/whatsapp/inbound/phone-echo-service'

const COMPANY = new Types.ObjectId()
const NUMBER = { _id: new Types.ObjectId(), companyId: COMPANY, phoneNumberId: 'P1', ativo: true }
const echo = (id = 'wamid.ECHO') => ({ wabaId: 'W1', phoneNumberId: 'P1', to: '5541999990000', message: { id, from: '554140000000', timestamp: '1749416390', type: 'text', text: { body: 'Oi, aqui é a Ana' } } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.numbers = [NUMBER]
  mocks.companies = [{ _id: COMPANY }]
  mocks.messageExists = false
  mocks.created = []
  mocks.convUpdates = []
  mocks.route.mockResolvedValue({ conversation: { _id: 'conv1' } })
})

describe('eco da Meta (coexistência)', () => {
  it('grava como enviada pelo celular na conversa do cliente (`to`) e conta como resposta humana sem regra de instância', async () => {
    expect(await processEchoEvent(echo())).toEqual({ outcome: 'registrada', failures: 0 })
    expect(mocks.route).toHaveBeenCalledWith(expect.objectContaining({ companyId: COMPANY, celular: expect.stringContaining('41999990000'), phoneNumberId: 'P1', whatsappNumberId: NUMBER._id }))
    expect(mocks.created).toEqual([expect.objectContaining({ direcao: 'saida', autor: 'usuario', userId: null, enviadaPeloCelular: true, status: 'enviada', canalMessageId: 'wamid.ECHO', conteudo: expect.objectContaining({ texto: 'Oi, aqui é a Ana' }) })])
    expect(mocks.onPhoneReply).toHaveBeenCalledWith(String(COMPANY), 'conv1', null)
  })

  it('não abre a janela de 24 h, não cria lead e não aciona o agente', async () => {
    await processEchoEvent(echo())
    const set = (mocks.convUpdates[0]![1] as { $set: Record<string, unknown> }).$set
    expect(set).not.toHaveProperty('janelaExpiraEm')
    expect(set).not.toHaveProperty('ultimaInteracaoClienteEm')
    expect(set.vez).toBe('cliente')
    expect(mocks.onInboundMessage).not.toHaveBeenCalled()
    expect(mocks.handleInboundForAgent).not.toHaveBeenCalled()
  })

  it('eco repetido é ignorado sem nova resposta humana', async () => {
    mocks.messageExists = true
    expect((await processEchoEvent(echo())).outcome).toBe('duplicada')
    expect(mocks.created).toEqual([])
    expect(mocks.onPhoneReply).not.toHaveBeenCalled()
  })

  it('número desativado, não cadastrado ou de empresa inativa: descartado', async () => {
    mocks.numbers = [{ ...NUMBER, ativo: false }]
    expect((await processEchoEvent(echo())).outcome).toBe('descartada')
    mocks.numbers = []
    expect((await processEchoEvent(echo())).outcome).toBe('descartada')
    mocks.numbers = [NUMBER]
    mocks.companies = []
    expect((await processEchoEvent(echo())).outcome).toBe('descartada')
    expect(mocks.created).toEqual([])
  })

  it('falha numa empresa é contada sem derrubar as demais', async () => {
    const other = new Types.ObjectId()
    mocks.numbers = [NUMBER, { ...NUMBER, _id: new Types.ObjectId(), companyId: other }]
    mocks.companies = [{ _id: COMPANY }, { _id: other }]
    mocks.route.mockRejectedValueOnce(new Error('banco fora'))
    expect(await processEchoEvent(echo())).toEqual({ outcome: 'registrada', failures: 1 })
  })
})
