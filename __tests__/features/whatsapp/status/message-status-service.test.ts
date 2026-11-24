import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  companies: [] as Array<{ companyId: unknown }>,
  message: null as Record<string, unknown> | null,
  messageUpdate: vi.fn(),
  recipientUpdate: vi.fn(),
  recipientUpdateOne: vi.fn(),
  publishCompany: vi.fn(),
  publishToConversation: vi.fn(),
  recordConversationEvent: vi.fn(),
  proposal: vi.fn(),
  quote: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publishCompany }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { find: () => ({ select: () => ({ lean: async () => mocks.companies }) }) } }))
vi.mock('@/lib/db/models/WhatsAppSendAttempt', () => ({ WhatsAppSendAttempt: { findOne: () => ({ select: () => ({ lean: async () => null }) }) } }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    findOne: () => ({ lean: async () => mocks.message }),
    findOneAndUpdate: (...args: unknown[]) => ({ lean: () => mocks.messageUpdate(...args) }),
  },
}))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: { exists: async () => null, findOneAndUpdate: (...args: unknown[]) => ({ lean: () => mocks.recipientUpdate(...args) }), updateOne: mocks.recipientUpdateOne } }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishToConversation: mocks.publishToConversation, recordConversationEvent: mocks.recordConversationEvent }))
vi.mock('@/features/proposals/services/proposal-send-service', () => ({ applyProposalDeliveryStatus: mocks.proposal }))
vi.mock('@/features/funnel/services/quote-send-service', () => ({ applyQuoteDeliveryStatus: mocks.quote }))

import { ADVANCES_FROM, applyStatusEvent } from '@/features/whatsapp/status/message-status-service'

const COMPANY = new Types.ObjectId()
const CONVERSATION = new Types.ObjectId()
const MESSAGE = { _id: new Types.ObjectId(), companyId: COMPANY, conversationId: CONVERSATION, status: 'enviada' }
const AT = new Date('2026-11-21T10:00:00Z')
const event = (status: string, errors: Array<Record<string, unknown>> = []) => ({ wabaId: 'W1', phoneNumberId: 'P1', id: 'wamid.OUT', status, timestamp: AT, recipientId: '55', errors })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.companies = [{ companyId: COMPANY }]
  mocks.message = MESSAGE
  mocks.messageUpdate.mockImplementation(async (_filter: unknown, update: { $set: Record<string, unknown> }) => ({ ...MESSAGE, ...update.$set }))
  mocks.recipientUpdate.mockResolvedValue(null)
  mocks.proposal.mockResolvedValue(undefined)
  mocks.quote.mockResolvedValue(undefined)
})

describe('ADVANCES_FROM', () => {
  it('só avança: enviando → enviada → entregue → lida; falha a partir de enviando/enviada/entregue', () => {
    expect(ADVANCES_FROM.enviada).toEqual(['enviando'])
    expect(ADVANCES_FROM.entregue).toEqual(['enviando', 'enviada'])
    expect(ADVANCES_FROM.lida).toEqual(['enviando', 'enviada', 'entregue'])
    expect(ADVANCES_FROM.falha).toEqual(['enviando', 'enviada', 'entregue'])
    expect(ADVANCES_FROM.falha).not.toContain('lida')
  })
})

describe('applyStatusEvent', () => {
  it('entregue: atualiza de forma atômica só a partir de status anteriores e avisa proposta e cotação', async () => {
    expect(await applyStatusEvent(event('delivered'))).toBe('updated')
    expect(mocks.messageUpdate).toHaveBeenCalledWith({ _id: MESSAGE._id, companyId: COMPANY, status: { $in: ['enviando', 'enviada'] } }, { $set: { status: 'entregue' } }, expect.anything())
    expect(mocks.publishToConversation).toHaveBeenCalledWith({ _id: CONVERSATION, companyId: COMPANY }, 'message-status', { messageId: String(MESSAGE._id), status: 'entregue' })
    expect(mocks.proposal).toHaveBeenCalledWith(expect.objectContaining({ _id: MESSAGE._id, status: 'entregue' }))
    expect(mocks.quote).toHaveBeenCalledWith(expect.objectContaining({ _id: MESSAGE._id, status: 'entregue' }))
  })

  it('ZC-37: o primeiro status com pricing grava a cobrança no destinatário da campanha (categoria em maiúsculas)', async () => {
    await applyStatusEvent({ ...event('delivered'), pricing: { billable: true, category: 'marketing', pricingModel: 'PMP', type: 'regular' } })
    expect(mocks.recipientUpdateOne).toHaveBeenCalledWith({ companyId: COMPANY, providerMessageId: 'wamid.OUT', cobranca: null }, { $set: { cobranca: { categoria: 'MARKETING', cobravel: true } } })
    mocks.recipientUpdateOne.mockClear()
    await applyStatusEvent({ ...event('read'), pricing: null })
    expect(mocks.recipientUpdateOne).not.toHaveBeenCalled()
  })

  it('evento fora de ordem (já lida) não muda nada', async () => {
    mocks.messageUpdate.mockResolvedValue(null)
    expect(await applyStatusEvent(event('delivered'))).toBe('unchanged')
    expect(mocks.publishToConversation).not.toHaveBeenCalled()
    expect(mocks.proposal).not.toHaveBeenCalled()
  })

  it('falha: grava o erro classificado com o código da Meta e registra o evento na conversa', async () => {
    expect(await applyStatusEvent(event('failed', [{ code: 131047, title: 'Re-engagement message' }]))).toBe('updated')
    const [filter, update] = mocks.messageUpdate.mock.calls[0]
    expect(filter.status).toEqual({ $in: ['enviando', 'enviada', 'entregue'] })
    expect(update.$set).toEqual({ status: 'falha', erro: { code: 'CUSTOMER_SERVICE_WINDOW_CLOSED', message: expect.stringContaining('(Meta 131047)'), retryable: false, metaCode: 131047 } })
    expect(mocks.recordConversationEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'falha_envio', conversationId: CONVERSATION }))
  })

  it('atualiza o destinatário da campanha pelo providerMessageId e publica a campanha', async () => {
    const campaignId = new Types.ObjectId()
    mocks.recipientUpdate.mockResolvedValue({ campaignId })
    await applyStatusEvent(event('read'))
    expect(mocks.recipientUpdate).toHaveBeenCalledWith(
      { companyId: COMPANY, providerMessageId: 'wamid.OUT', status: { $in: ['pendente', 'enviado', 'entregue'] } },
      { $set: { status: 'lida', lidaEm: AT } },
      expect.anything(),
    )
    expect(mocks.publishCompany).toHaveBeenCalledWith({ companyId: String(COMPANY), filialId: null, event: 'campaign-updated', payload: { campaignId: String(campaignId) } })
  })

  it('mensagem fora do histórico mas destinatário de campanha conhecido → updated', async () => {
    mocks.message = null
    mocks.recipientUpdate.mockResolvedValue({ campaignId: new Types.ObjectId() })
    expect(await applyStatusEvent(event('delivered'))).toBe('updated')
    expect(mocks.recipientUpdate.mock.calls[0][1]).toEqual({ $set: { status: 'entregue', entregueEm: AT } })
    expect(mocks.messageUpdate).not.toHaveBeenCalled()
  })

  it('mensagem desconhecida → not_found; número não cadastrado → not_found; status desconhecido → ignored', async () => {
    mocks.message = null
    expect(await applyStatusEvent(event('delivered'))).toBe('not_found')
    mocks.companies = []
    expect(await applyStatusEvent(event('delivered'))).toBe('not_found')
    expect(await applyStatusEvent(event('deleted'))).toBe('ignored')
  })

  it('falha ao avisar a proposta não interrompe o status', async () => {
    mocks.proposal.mockRejectedValue(new Error('x'))
    expect(await applyStatusEvent(event('sent'))).toBe('updated')
    expect(mocks.quote).toHaveBeenCalled()
  })
})
