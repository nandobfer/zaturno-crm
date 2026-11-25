import { describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import type { IConversation } from '@/lib/db/models/Conversation'

const mocks = vi.hoisted(() => ({ send: vi.fn(), payloadFor: vi.fn() }))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: mocks.send }))
vi.mock('@/features/conversations/services/send-service', () => ({ payloadFor: mocks.payloadFor }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishConversationUpdated: vi.fn(), publishToConversation: vi.fn() }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: () => ({ lean: async () => ({ celular: '5541999990000' }) }) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { updateOne: vi.fn(), findById: () => ({ lean: async () => ({}) }) } }))
vi.mock('@/lib/db/models/Message', () => ({ Message: {
  create: async (doc: object) => ({ toObject: () => ({ ...doc, _id: new Types.ObjectId() }) }),
  updateOne: vi.fn(),
  findById: () => ({ select: () => ({ lean: async () => ({ status: 'enviada' }) }) }),
} }))

import { sendAgentDocument, sendAgentMessages } from '@/features/sales-agent/services/agent-messages'

describe('origem dos envios do Agente Atendente', () => {
  it('atribui texto e documento ao agente no ponto único de envio', async () => {
    const conversation = { _id: new Types.ObjectId(), companyId: new Types.ObjectId(), contactId: new Types.ObjectId(), whatsappNumberId: new Types.ObjectId() } as IConversation
    const agent = { agenteNome: 'Ana', sessionId: new Types.ObjectId() }
    const document = { type: 'media', mediaType: 'document', referenceUrl: 'https://storage/cotacao.pdf' }
    mocks.send.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.1' })
    mocks.payloadFor.mockResolvedValue(document)
    await sendAgentMessages(conversation, { ...agent, textos: ['Olá'] })
    await sendAgentDocument(conversation, { ...agent, storageKey: 'cotacao.pdf', fileName: 'cotacao.pdf', size: 10, legenda: '' })

    expect(mocks.send).toHaveBeenCalledTimes(2)
    expect(mocks.send).toHaveBeenNthCalledWith(1, expect.objectContaining({ origem: 'agente', payload: { type: 'text', text: 'Olá' } }))
    expect(mocks.send).toHaveBeenNthCalledWith(2, expect.objectContaining({ origem: 'agente', payload: document }))
  })
})
