import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/**
 * ZC-81 (D2/D10/D11): contatos e histórico do app WhatsApp Business num número conectado em coexistência. Entregues a
 * cada empresa ativa com o número ativo, sem lead, sem agente, sem não lidas, sem janela de 24 h e sem notificação por
 * mensagem; idempotente por `canalMessageId`; contato removido no app não apaga o do CRM.
 */

const mocks = vi.hoisted(() => ({
  numbers: [] as Array<Record<string, unknown>>,
  matched: 1,
  companies: [] as Array<Record<string, unknown>>,
  contacts: [] as Array<Record<string, unknown>>,
  known: new Set<string>(),
  created: [] as Array<Record<string, unknown>>,
  convUpdates: [] as Array<[unknown, unknown]>,
  numberUpdates: [] as Array<[unknown, unknown]>,
  contactUpdates: [] as Array<[unknown, unknown]>,
  route: vi.fn(),
  createUnidentified: vi.fn(),
  publishConversationUpdated: vi.fn(),
  publishToConversation: vi.fn(),
  publishNumber: vi.fn(),
  onInboundMessage: vi.fn(),
  handleInboundForAgent: vi.fn(),
  onPhoneReply: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({
  WhatsAppNumber: {
    find: () => ({ lean: async () => mocks.numbers }),
    updateOne: async (filter: unknown, update: unknown) => (mocks.numberUpdates.push([filter, update]), { matchedCount: mocks.matched, modifiedCount: mocks.matched }),
  },
}))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: () => ({ select: () => ({ lean: async () => mocks.companies }) }) } }))
vi.mock('@/lib/db/models/Contact', () => ({
  Contact: {
    find: (filter: { companyId: unknown; celular: string }) => ({ lean: async () => mocks.contacts.filter((item) => String(item.companyId) === String(filter.companyId) && item.celular === filter.celular) }),
    updateMany: async (filter: unknown, update: unknown) => (mocks.contactUpdates.push([filter, update]), { modifiedCount: 1 }),
  },
}))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    exists: async (filter: { companyId: unknown; canalMessageId: string }) => (mocks.known.has(`${String(filter.companyId)}:${filter.canalMessageId}`) ? { _id: 'm' } : null),
    create: async (doc: Record<string, unknown>) => {
      mocks.known.add(`${String(doc.companyId)}:${doc.canalMessageId as string}`)
      mocks.created.push(doc)
      return { toObject: () => doc }
    },
  },
}))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    updateOne: async (filter: unknown, update: unknown) => (mocks.convUpdates.push([filter, update]), { modifiedCount: 1 }),
    findOne: () => ({ lean: async () => ({ _id: CONV, companyId: COMPANY }) }),
  },
}))
vi.mock('@/features/whatsapp/inbound/routing', () => ({ routeInboundInCompany: mocks.route, createUnidentified: mocks.createUnidentified }))
vi.mock('@/features/whatsapp/realtime', () => ({ publishWhatsAppEvent: mocks.publishNumber }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishConversationUpdated: mocks.publishConversationUpdated, publishToConversation: mocks.publishToConversation }))
vi.mock('@/features/sales-agent/services/session-service', () => ({ onPhoneReply: mocks.onPhoneReply }))
vi.mock('@/features/sales-agent/services/turn-service', () => ({ handleInboundForAgent: mocks.handleInboundForAgent }))
vi.mock('@/features/funnel/services/lead-automation', () => ({ onInboundMessage: mocks.onInboundMessage }))

import { processContactSyncEvent, processHistoryEvent } from '@/features/whatsapp/inbound/coexistence-sync-service'

const COMPANY = new Types.ObjectId()
const OTHER = new Types.ObjectId()
const CONV = new Types.ObjectId()
const coexistencia = { conectadoEm: new Date(), contatos: { situacao: 'solicitada', requestId: 'r1', atualizadoEm: new Date() }, historico: { situacao: 'solicitada', requestId: 'r2', atualizadoEm: new Date() } }
const NUMBER = { _id: new Types.ObjectId(), companyId: COMPANY, phoneNumberId: 'P1', ativo: true, coexistencia }
const OTHER_NUMBER = { _id: new Types.ObjectId(), companyId: OTHER, phoneNumberId: 'P1', ativo: true, coexistencia }
const CLIENT = '5541999990000'
const BUSINESS = '554140000000'

const history = (overrides: Record<string, unknown> = {}) => ({
  wabaId: 'W1',
  phoneNumberId: 'P1',
  phase: 0,
  progress: 40,
  threads: [
    {
      contact: CLIENT,
      messages: [
        { id: 'wamid.IN', from: CLIENT, timestamp: '1749416390', type: 'text', text: { body: 'Bom dia' } },
        { id: 'wamid.OUT', from: BUSINESS, timestamp: '1749416400', type: 'text', text: { body: 'Olá! Como posso ajudar?' } },
      ],
    },
  ],
  error: null,
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.numbers = [NUMBER, OTHER_NUMBER]
  mocks.companies = [{ _id: COMPANY }, { _id: OTHER }]
  mocks.contacts = []
  mocks.known = new Set()
  mocks.created = []
  mocks.convUpdates = []
  mocks.numberUpdates = []
  mocks.contactUpdates = []
  mocks.matched = 1
  mocks.route.mockResolvedValue({ conversation: { _id: CONV } })
})

describe('histórico do app (`history`)', () => {
  it('cliente entra como entrada e o número como saída "Enviada pelo celular", em cada empresa com o número', async () => {
    expect(await processHistoryEvent(history())).toEqual({ imported: 4, failures: 0 })
    const ofCompany = mocks.created.filter((doc) => String(doc.companyId) === String(COMPANY))
    expect(ofCompany).toEqual([
      expect.objectContaining({ direcao: 'entrada', autor: 'cliente', status: 'recebida', canalMessageId: 'wamid.IN', whatsappNumberId: NUMBER._id }),
      expect.objectContaining({ direcao: 'saida', autor: 'usuario', userId: null, enviadaPeloCelular: true, status: 'enviada', canalMessageId: 'wamid.OUT' }),
    ])
    expect(mocks.route).toHaveBeenCalledWith(expect.objectContaining({ companyId: COMPANY, celular: expect.stringContaining('41999990000'), whatsappNumberId: NUMBER._id }))
  })

  it('não cria lead, não aciona o agente, não abre a janela de 24 h, não soma não lidas e avisa uma vez por conversa', async () => {
    await processHistoryEvent(history())
    expect(mocks.onInboundMessage).not.toHaveBeenCalled()
    expect(mocks.handleInboundForAgent).not.toHaveBeenCalled()
    expect(mocks.onPhoneReply).not.toHaveBeenCalled()
    expect(mocks.publishToConversation).not.toHaveBeenCalled()
    const updates = JSON.stringify(mocks.convUpdates)
    expect(updates).not.toContain('janelaExpiraEm')
    expect(updates).not.toContain('naoLidas')
    expect(mocks.publishConversationUpdated).toHaveBeenCalledTimes(2)
  })

  it('o mesmo lote repetido não duplica nada', async () => {
    await processHistoryEvent(history())
    mocks.created = []
    expect(await processHistoryEvent(history())).toEqual({ imported: 0, failures: 0 })
    expect(mocks.created).toEqual([])
  })

  it('progresso vira "recebendo" com o percentual; 100% conclui', async () => {
    await processHistoryEvent(history({ threads: [], progress: 40 }))
    expect(mocks.numberUpdates[0]![1]).toEqual({ $set: { 'coexistencia.historico': expect.objectContaining({ situacao: 'recebendo', progresso: 40, requestId: 'r2' }) } })
    mocks.numberUpdates = []
    await processHistoryEvent(history({ threads: [], progress: 100 }))
    expect(mocks.numberUpdates[0]![1]).toEqual({ $set: { 'coexistencia.historico': expect.objectContaining({ situacao: 'concluida', progresso: 100 }) } })
    expect(mocks.publishNumber).toHaveBeenCalledWith(String(COMPANY), 'whatsapp-number-updated', { numberId: String(NUMBER._id), acao: 'atualizado' })
  })

  it('F3: lote atrasado não regride — "recebendo" só grava sem estado final e sem percentual maior; erro não desfaz "concluida"', async () => {
    const { historyGuard } = await import('@/features/whatsapp/inbound/coexistence-sync-service')
    expect(historyGuard({ situacao: 'recebendo', progresso: 40 })).toEqual({
      'coexistencia.historico.situacao': { $nin: ['concluida', 'recusada', 'falhou'] },
      $or: [{ 'coexistencia.historico.progresso': null }, { 'coexistencia.historico.progresso': { $lte: 40 } }],
    })
    expect(historyGuard({ situacao: 'recusada', progresso: null })).toEqual({ 'coexistencia.historico.situacao': { $ne: 'concluida' } })
    expect(historyGuard({ situacao: 'concluida', progresso: 100 })).toEqual({})

    mocks.numbers = [NUMBER]
    mocks.companies = [{ _id: COMPANY }]
    await processHistoryEvent(history({ threads: [], progress: 40 }))
    expect(mocks.numberUpdates[0]![0]).toMatchObject({ _id: NUMBER._id, companyId: COMPANY, 'coexistencia.historico.situacao': { $nin: ['concluida', 'recusada', 'falhou'] } })
    // Já concluído (o filtro não casa): nada muda e não há evento.
    mocks.matched = 0
    mocks.publishNumber.mockClear()
    await processHistoryEvent(history({ threads: [], progress: 40 }))
    expect(mocks.publishNumber).not.toHaveBeenCalled()
  })

  it('F4: cliente com e sem o 9º dígito entre a conversa e o `from` continua como entrada', async () => {
    mocks.numbers = [NUMBER]
    mocks.companies = [{ _id: COMPANY }]
    await processHistoryEvent(history({ threads: [{ contact: '554199990000', messages: [{ id: 'wamid.9', from: '5541999990000', timestamp: '1749416390', type: 'text', text: { body: 'Oi' } }] }] }))
    expect(mocks.created).toEqual([expect.objectContaining({ direcao: 'entrada', autor: 'cliente', canalMessageId: 'wamid.9' })])
    expect(mocks.created[0]).not.toHaveProperty('enviadaPeloCelular')
  })

  it('compartilhamento recusado no celular (2593109) → "recusada", sem importar', async () => {
    await processHistoryEvent(history({ threads: [], error: { code: 2593109, message: 'History sharing is turned off by the business' } }))
    expect(mocks.numberUpdates[0]![1]).toEqual({ $set: { 'coexistencia.historico': expect.objectContaining({ situacao: 'recusada', motivo: 'O compartilhamento do histórico foi recusado no app WhatsApp Business.' }) } })
    expect(mocks.created).toEqual([])
  })

  it('número desativado ou de empresa inativa não recebe', async () => {
    mocks.numbers = [{ ...NUMBER, ativo: false }, OTHER_NUMBER]
    mocks.companies = []
    expect(await processHistoryEvent(history())).toEqual({ imported: 0, failures: 0 })
    expect(mocks.created).toEqual([])
  })
})

describe('contatos do app (`smb_app_state_sync`)', () => {
  const sync = (contacts: Array<{ phone: string; name: string | null; action: string }>) => ({ wabaId: 'W1', phoneNumberId: 'P1', contacts })

  it('cria o contato que não existe (sem lead nem conversa) e ignora "remove"', async () => {
    mocks.numbers = [NUMBER]
    mocks.companies = [{ _id: COMPANY }]
    await processContactSyncEvent(sync([{ phone: CLIENT, name: 'Ana Souza', action: 'add' }, { phone: '5541888880000', name: 'Bia', action: 'remove' }]))
    expect(mocks.createUnidentified).toHaveBeenCalledTimes(1)
    expect(mocks.createUnidentified).toHaveBeenCalledWith(COMPANY, expect.stringContaining('41999990000'), 'Ana Souza')
    expect(mocks.route).not.toHaveBeenCalled()
    expect(mocks.onInboundMessage).not.toHaveBeenCalled()
    expect(mocks.numberUpdates[0]![1]).toEqual({ $set: { 'coexistencia.contatos': expect.objectContaining({ situacao: 'concluida' }) } })
  })

  it('o nome do app só entra no contato do CRM que ainda não tem nome', async () => {
    mocks.numbers = [NUMBER]
    mocks.companies = [{ _id: COMPANY }]
    const { canonicalizeChannelNumber } = await import('@/features/clients/utils/phone')
    const celular = canonicalizeChannelNumber(CLIENT)
    mocks.contacts = [{ _id: new Types.ObjectId(), companyId: COMPANY, celular, nome: 'Ana (cliente antiga)' }]
    await processContactSyncEvent(sync([{ phone: CLIENT, name: 'Ana Souza', action: 'add' }]))
    expect(mocks.contactUpdates).toEqual([])
    const unnamed = { _id: new Types.ObjectId(), companyId: COMPANY, celular, nome: `+${celular}` }
    mocks.contacts = [unnamed]
    await processContactSyncEvent(sync([{ phone: CLIENT, name: 'Ana Souza', action: 'add' }]))
    expect(mocks.contactUpdates).toEqual([[{ companyId: COMPANY, _id: { $in: [unnamed._id] } }, { $set: { nome: 'Ana Souza' } }]])
    expect(mocks.createUnidentified).not.toHaveBeenCalled()
  })
})
