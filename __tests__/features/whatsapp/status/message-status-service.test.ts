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
  attempt: null as Record<string, unknown> | null,
  attemptFind: vi.fn(),
  recipientExists: vi.fn(),
  complete: vi.fn(),
  logError: vi.fn(),
  sentUpdateMany: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: mocks.logError }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publishCompany }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { find: () => ({ select: () => ({ lean: async () => mocks.companies }) }) } }))
vi.mock('@/lib/db/models/WhatsAppSendAttempt', () => ({ WhatsAppSendAttempt: { findOne: (filter: unknown) => { mocks.attemptFind(filter); return { select: () => ({ lean: async () => mocks.attempt }) } } } }))
vi.mock('@/features/campaigns/dispatch/accepted-recipient', () => ({ completeAcceptedRecipient: mocks.complete }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    findOne: () => ({ lean: async () => mocks.message }),
    findOneAndUpdate: (...args: unknown[]) => ({ lean: () => mocks.messageUpdate(...args) }),
  },
}))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: { exists: mocks.recipientExists, findOneAndUpdate: (...args: unknown[]) => ({ lean: () => mocks.recipientUpdate(...args) }), updateOne: mocks.recipientUpdateOne } }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishToConversation: mocks.publishToConversation, recordConversationEvent: mocks.recordConversationEvent }))
vi.mock('@/features/proposals/services/proposal-send-service', () => ({ applyProposalDeliveryStatus: mocks.proposal }))
vi.mock('@/features/funnel/services/quote-send-service', () => ({ applyQuoteDeliveryStatus: mocks.quote }))
vi.mock('@/lib/db/models/WhatsAppSentMessage', () => ({ WhatsAppSentMessage: { updateMany: mocks.sentUpdateMany } }))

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
  mocks.attempt = null
  mocks.recipientExists.mockResolvedValue(null)
  mocks.recipientUpdateOne.mockResolvedValue({ modifiedCount: 1 })
  mocks.complete.mockResolvedValue(undefined)
  mocks.sentUpdateMany.mockResolvedValue({ modifiedCount: 1 })
})

describe('ZC-45: registro de custo (whatsapp_sent_messages)', () => {
  it('status só avança e o primeiro pricing grava a cobrança em todas as empresas do número', async () => {
    const OTHER = new Types.ObjectId()
    mocks.companies = [{ companyId: COMPANY }, { companyId: OTHER }]
    await applyStatusEvent({ ...event('delivered'), pricing: { billable: true, category: 'marketing', type: 'regular' } })
    const [statusCall, pricingCall] = mocks.sentUpdateMany.mock.calls as Array<[Record<string, unknown>, { $set: Record<string, unknown> }]>
    expect(statusCall[0]).toMatchObject({ companyId: { $in: [COMPANY, OTHER] }, providerMessageId: 'wamid.OUT', status: { $in: ['enviada'] } })
    expect(statusCall[1]).toEqual({ $set: { status: 'entregue' } })
    expect(pricingCall[0]).toMatchObject({ cobranca: null, providerMessageId: 'wamid.OUT' })
    expect(pricingCall[1]).toEqual({ $set: { cobranca: { categoria: 'MARKETING', cobravel: true, tipo: 'regular' } } })
  })

  it('lida não volta para entregue: só parte de enviada/entregue', async () => {
    await applyStatusEvent(event('read'))
    expect(mocks.sentUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ status: { $in: ['enviada', 'entregue'] } }), { $set: { status: 'lida' } })
    expect(mocks.sentUpdateMany).toHaveBeenCalledTimes(1)
  })

  it('falha ao gravar o registro de custo não derruba o webhook', async () => {
    mocks.sentUpdateMany.mockRejectedValue(new Error('banco indisponível'))
    expect(await applyStatusEvent(event('delivered'))).toBe('updated')
  })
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

  it('ZC-37/ZC-45: o primeiro status com pricing grava a cobrança (com o tipo) no destinatário da campanha (categoria em maiúsculas)', async () => {
    await applyStatusEvent({ ...event('delivered'), pricing: { billable: true, category: 'marketing', pricingModel: 'PMP', type: 'regular' } })
    expect(mocks.recipientUpdateOne).toHaveBeenCalledWith({ companyId: COMPANY, providerMessageId: 'wamid.OUT', cobranca: null }, { $set: { cobranca: { categoria: 'MARKETING', cobravel: true, tipo: 'regular' } } })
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

  describe('ZC-37: aceite persistido antes de o motor vincular o destinatário', () => {
    const CAMPAIGN = 'c0c0c0c0c0c0c0c0c0c0c0c0'
    const RECIPIENT = 'a00000000000000000000001'
    const SENT_AT = new Date('2026-11-21T09:58:00Z')
    const STARTED_AT = new Date('2026-11-21T09:57:59.500Z')
    const ACCEPTED_AT = new Date('2026-11-21T09:57:59.600Z')
    const accepted = (key = `campaign:${CAMPAIGN}:${RECIPIENT}:2`) => ({ idempotencyKey: key, updatedAt: SENT_AT, result: { status: 'sent', providerMessageId: 'wamid.OUT', chamadaEm: STARTED_AT, aceitoEm: ACCEPTED_AT } })
    const linkCall = () => mocks.recipientUpdateOne.mock.calls.find(([filter]) => (filter as Record<string, unknown>)._id === RECIPIENT)

    beforeEach(() => {
      mocks.message = null
      mocks.attempt = accepted()
      mocks.recipientUpdate.mockResolvedValueOnce(null).mockResolvedValueOnce({ campaignId: new Types.ObjectId(CAMPAIGN) })
    })

    it('vincula pela tentativa da mesma empresa e Phone ID, avança e registra conversa e lead uma vez', async () => {
      expect(await applyStatusEvent(event('delivered'))).toBe('updated')
      expect(mocks.attemptFind).toHaveBeenCalledWith(expect.objectContaining({ companyId: COMPANY, phoneNumberId: 'P1', state: 'completed', 'result.status': 'sent', 'result.providerMessageId': 'wamid.OUT' }))
      expect(linkCall()).toEqual([
        { companyId: COMPANY, campaignId: CAMPAIGN, _id: RECIPIENT, providerMessageId: null, status: 'pendente', 'envio.seq': 2 },
        // ZC-90: os horários do canal guardados com o resultado da chave vão junto, para a atribuição da resposta sem citação.
        { $set: { providerMessageId: 'wamid.OUT', enviadoEm: SENT_AT, envioIniciadoEm: STARTED_AT, envioAceitoEm: ACCEPTED_AT, 'envio.chave': `campaign:${CAMPAIGN}:${RECIPIENT}:2`, 'envio.reservadoAte': null } },
      ])
      expect(mocks.recipientUpdate).toHaveBeenCalledTimes(2)
      expect(mocks.complete).toHaveBeenCalledExactlyOnceWith(COMPANY, RECIPIENT, 'wamid.OUT', SENT_AT)
    })

    it('seq diferente ou destinatário de outra empresa (nada modificado) não vincula nem registra', async () => {
      mocks.recipientUpdateOne.mockResolvedValue({ modifiedCount: 0 })
      mocks.recipientUpdate.mockReset().mockResolvedValue(null)
      expect(await applyStatusEvent(event('delivered'))).toBe('not_found')
      expect(linkCall()).toBeDefined()
      expect(mocks.complete).not.toHaveBeenCalled()
    })

    it('chave que não é de campanha não vincula', async () => {
      mocks.attempt = accepted('conversation:abc')
      mocks.recipientUpdate.mockReset().mockResolvedValue(null)
      await applyStatusEvent(event('delivered'))
      expect(linkCall()).toBeUndefined()
      expect(mocks.complete).not.toHaveBeenCalled()
    })

    it('destinatário que já tem o identificador da Meta não dispara o vínculo', async () => {
      mocks.recipientExists.mockResolvedValue({ _id: RECIPIENT })
      mocks.recipientUpdate.mockReset().mockResolvedValue(null)
      await applyStatusEvent(event('delivered'))
      expect(mocks.attemptFind).not.toHaveBeenCalled()
      expect(mocks.complete).not.toHaveBeenCalled()
    })

    it('falha ao registrar conversa e lead vai para o log e não derruba o webhook', async () => {
      mocks.complete.mockRejectedValue(new Error('banco indisponível'))
      expect(await applyStatusEvent(event('delivered'))).toBe('updated')
      expect(mocks.logError).toHaveBeenCalledWith(expect.objectContaining({ recipientId: RECIPIENT }), expect.stringContaining('envio recuperado'))
      expect(mocks.messageUpdate).not.toHaveBeenCalled()
    })

    it('falha da Meta: a mensagem recém-registrada na conversa recebe a falha e o evento falha_envio', async () => {
      mocks.complete.mockImplementation(async () => { mocks.message = MESSAGE })
      expect(await applyStatusEvent(event('failed', [{ code: 131047, title: 'Re-engagement message' }]))).toBe('updated')
      expect(mocks.messageUpdate).toHaveBeenCalledWith(
        { _id: MESSAGE._id, companyId: COMPANY, status: { $in: ['enviando', 'enviada', 'entregue'] } },
        { $set: { status: 'falha', erro: expect.objectContaining({ code: 'CUSTOMER_SERVICE_WINDOW_CLOSED', metaCode: 131047 }) } },
        expect.anything(),
      )
      expect(mocks.recordConversationEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'falha_envio', conversationId: CONVERSATION }))
    })

    it('entrega: a mensagem recuperada sai de enviada para entregue', async () => {
      mocks.complete.mockImplementation(async () => { mocks.message = MESSAGE })
      await applyStatusEvent(event('delivered'))
      expect(mocks.messageUpdate).toHaveBeenCalledWith(expect.objectContaining({ _id: MESSAGE._id }), { $set: { status: 'entregue' } }, expect.anything())
      expect(mocks.publishToConversation).toHaveBeenCalledWith({ _id: CONVERSATION, companyId: COMPANY }, 'message-status', { messageId: String(MESSAGE._id), status: 'entregue' })
    })
  })

  it('falha ao avisar a proposta não interrompe o status', async () => {
    mocks.proposal.mockRejectedValue(new Error('x'))
    expect(await applyStatusEvent(event('sent'))).toBe('updated')
    expect(mocks.quote).toHaveBeenCalled()
  })
})
