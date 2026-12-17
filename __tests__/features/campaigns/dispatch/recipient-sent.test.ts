import { beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica; estes testes não exercitam a configuração.
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../../helpers/funnel-board')).funnelBoardServiceMock())
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  conversation: null as Record<string, unknown> | null,
  client: null as Record<string, unknown> | null,
  messageCreate: vi.fn(),
  conversationUpdate: vi.fn(),
  recipientUpdate: vi.fn(),
  createLead: vi.fn(),
  evaluate: vi.fn(),
  reserve: vi.fn(),
  publishTo: vi.fn(),
  storedRecipient: null as Record<string, unknown> | null,
  storedCampaign: null as Record<string, unknown> | null,
  availability: vi.fn(),
  handToAgent: vi.fn(),
  releaseHandover: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    findOneAndUpdate: () => ({ lean: async () => mocks.conversation }),
    updateOne: mocks.conversationUpdate,
    findById: () => ({ lean: async () => mocks.conversation }),
  },
}))
vi.mock('@/lib/db/models/Message', () => ({ Message: { create: mocks.messageCreate } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => ({ select: () => ({ lean: async () => mocks.client }) }) } }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: { updateOne: mocks.recipientUpdate, findOne: () => ({ lean: async () => mocks.storedRecipient }) } }))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { findOne: () => ({ lean: async () => mocks.storedCampaign }) } }))
vi.mock('@/features/whatsapp/templates/template-service', () => ({ findSentTemplate: vi.fn(async () => ({ templateId: 't1' })) }))
vi.mock('@/features/campaigns/services/dispatch-data', () => ({ loadRecipientContexts: vi.fn(async () => [{ data: { contato: { nome: 'Ana' } } }]) }))
vi.mock('@/features/campaigns/dispatch/message-builder', () => ({ buildCampaignBase: vi.fn(async () => ({})), renderFor: () => 'Olá Ana' }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishToConversation: mocks.publishTo, publishConversationUpdated: vi.fn() }))
vi.mock('@/features/conversations/services/conversation-assignment', () => ({ evaluateConversationOwner: mocks.evaluate }))
vi.mock('@/features/conversations/services/campaign-reservation', () => ({ reserveForCampaign: mocks.reserve }))
vi.mock('@/features/funnel/services/lead-creation-service', () => ({ createLead: mocks.createLead }))
vi.mock('@/features/sales-agent/services/availability', () => ({ salesAgentAvailableFor: mocks.availability }))
vi.mock('@/features/sales-agent/services/session-service', () => ({ handToAgentForCampaign: mocks.handToAgent, releaseCampaignHandover: mocks.releaseHandover }))

import { applyRecipientSent } from '@/features/campaigns/dispatch/recipient-sent'
import { completeAcceptedRecipient } from '@/features/campaigns/dispatch/accepted-recipient'
import { getFunnelBoard } from '@/features/funnel/services/funnel-board-service'
import { DEFAULT_FUNNEL_BOARD } from '@/features/funnel/board'

const COMPANY = new Types.ObjectId()
const SELLER = new Types.ObjectId()
const campaign = { _id: new Types.ObjectId(), companyId: COMPANY, template: { templateId: 't1', nome: 'promo', idioma: 'pt_BR' }, alocacao: { reservaHoras: 12 } }
const recipient = (over: Record<string, unknown> = {}) => ({ _id: new Types.ObjectId(), clientId: new Types.ObjectId(), contactId: new Types.ObjectId(), responsavelId: SELLER, leadId: null, ...over })
const sentAt = new Date('2026-11-18T15:00:00Z')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.conversation = { _id: new Types.ObjectId(), companyId: COMPANY, responsavelId: null }
  mocks.client = { _id: new Types.ObjectId(), filialId: null, optOut: false }
  mocks.messageCreate.mockResolvedValue({ _id: new Types.ObjectId() })
  mocks.evaluate.mockResolvedValue('atribuida')
  mocks.reserve.mockResolvedValue(true)
  mocks.createLead.mockResolvedValue({ lead: { _id: new Types.ObjectId() }, created: true })
  mocks.availability.mockResolvedValue({ disponivel: true, motivo: null })
  mocks.handToAgent.mockResolvedValue(true)
  mocks.releaseHandover.mockResolvedValue(true)
})

describe('destinatário enviado pelo motor', () => {
  it('registra o template na conversa, atribui ao responsável com a reserva da campanha e cria o lead em Prospecção', async () => {
    await applyRecipientSent({ campaign: campaign as never, recipient: recipient() as never, providerMessageId: 'wamid.1', texto: 'Olá Ana', sentAt })
    expect(mocks.messageCreate).toHaveBeenCalledWith(expect.objectContaining({ direcao: 'saida', tipo: 'template', canalMessageId: 'wamid.1', campanhaId: campaign._id, conteudo: expect.objectContaining({ texto: 'Olá Ana', templateName: 'promo' }) }))
    expect(mocks.evaluate).toHaveBeenCalledWith(mocks.conversation!._id, { origem: 'campanha', candidatoId: String(SELLER) })
    expect(mocks.reserve).toHaveBeenCalledWith(mocks.conversation!._id, { userId: String(SELLER), campanhaId: campaign._id, horas: 12 })
    expect(mocks.createLead).toHaveBeenCalledWith(expect.objectContaining({ etapa: 'prospeccao', origem: 'campanha', campanhaOrigemId: campaign._id, responsavelId: SELLER }))
    expect(mocks.recipientUpdate).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({ leadId: expect.anything(), messageId: expect.anything() }) })
  })

  it('reentrega (canalMessageId já gravado): não duplica a mensagem; cliente em opt-out não vira lead', async () => {
    mocks.messageCreate.mockRejectedValue(Object.assign(new Error('dup'), { code: 11000 }))
    mocks.client = { _id: new Types.ObjectId(), filialId: null, optOut: true }
    await applyRecipientSent({ campaign: campaign as never, recipient: recipient() as never, providerMessageId: 'wamid.1', texto: 'Olá', sentAt })
    expect(mocks.publishTo).not.toHaveBeenCalled()
    expect(mocks.createLead).not.toHaveBeenCalled()
  })

  it('o lead da campanha nasce na coluna de ENTRADA configurada pela empresa (ZC-29)', async () => {
    vi.mocked(getFunnelBoard).mockResolvedValueOnce({ ...DEFAULT_FUNNEL_BOARD, automacoes: { entrada: 'col-campanha', resposta: 'lead', primeiraCotacao: 'venda_quente' } })
    await applyRecipientSent({ campaign: campaign as never, recipient: recipient() as never, providerMessageId: 'wamid.3', texto: 'Olá', sentAt })
    expect(getFunnelBoard).toHaveBeenCalledWith(String(COMPANY))
    expect(mocks.createLead).toHaveBeenCalledWith(expect.objectContaining({ etapa: 'col-campanha', origem: 'campanha' }))
  })

  it('envio recuperado pela tentativa aceita (webhook ou retomada): registra a mensagem na conversa e cria o lead, sem reenviar', async () => {
    const stored = recipient({ campaignId: campaign._id, providerMessageId: 'wamid.aceito', status: 'entregue' })
    mocks.storedRecipient = stored
    mocks.storedCampaign = { ...campaign, whatsappNumberId: new Types.ObjectId() }
    await completeAcceptedRecipient(COMPANY, stored._id, 'wamid.aceito', sentAt)
    expect(mocks.messageCreate).toHaveBeenCalledWith(expect.objectContaining({ canalMessageId: 'wamid.aceito', campanhaId: campaign._id, enviadaEm: sentAt, conteudo: expect.objectContaining({ texto: 'Olá Ana' }) }))
    expect(mocks.createLead).toHaveBeenCalledWith(expect.objectContaining({ origem: 'campanha', campanhaOrigemId: campaign._id }))
    expect(mocks.recipientUpdate).toHaveBeenCalledWith({ _id: stored._id }, { $set: expect.objectContaining({ leadId: expect.anything(), messageId: expect.anything() }) })
  })

  it('conversa que já tem responsável não muda de dono; destinatário com lead mantém o lead', async () => {
    mocks.conversation = { _id: new Types.ObjectId(), companyId: COMPANY, responsavelId: new Types.ObjectId() }
    await applyRecipientSent({ campaign: campaign as never, recipient: recipient({ leadId: new Types.ObjectId() }) as never, providerMessageId: 'wamid.2', texto: 'Olá', sentAt })
    expect(mocks.evaluate).not.toHaveBeenCalled()
    expect(mocks.createLead).not.toHaveBeenCalled()
    expect(mocks.recipientUpdate).toHaveBeenCalledWith(expect.anything(), { $set: { messageId: expect.anything() } })
  })

  it('modo manual (regressão ZC-90): responsável do rodízio com reserva e lead com responsável', async () => {
    const manual = { ...campaign, alocacao: { modo: 'manual', vendedores: [SELLER], reservaHoras: 6 } }
    await applyRecipientSent({ campaign: manual as never, recipient: recipient() as never, providerMessageId: 'wamid.m', texto: 'Olá', sentAt })
    expect(mocks.handToAgent).not.toHaveBeenCalled()
    expect(mocks.reserve).toHaveBeenCalledWith(mocks.conversation!._id, { userId: String(SELLER), campanhaId: campaign._id, horas: 6 })
    expect(mocks.createLead).toHaveBeenCalledWith(expect.objectContaining({ responsavelId: SELLER }))
  })
})

describe('alocação "Agente Atendente" (ZC-90)', () => {
  const agentCampaign = { ...campaign, alocacao: { modo: 'agente', vendedores: [], reservaHoras: 12 } }

  it('a conversa fica com o agente: sem responsável, sem reserva, sem regra da carteira; o lead nasce sem responsável', async () => {
    await applyRecipientSent({ campaign: agentCampaign as never, recipient: recipient({ responsavelId: null }) as never, providerMessageId: 'wamid.a', texto: 'Olá', sentAt })
    expect(mocks.handToAgent).toHaveBeenCalledWith(String(COMPANY), mocks.conversation!._id, campaign._id, sentAt)
    expect(mocks.evaluate).not.toHaveBeenCalled()
    expect(mocks.reserve).not.toHaveBeenCalled()
    expect(mocks.createLead).toHaveBeenCalledWith(expect.objectContaining({ etapa: 'prospeccao', origem: 'campanha', responsavelId: null }))
  })

  it('agente indisponível no envio: regra da carteira sem candidato e sem reserva (nunca sem destino)', async () => {
    mocks.availability.mockResolvedValue({ disponivel: false, motivo: 'O Agente Atendente está desligado nesta empresa.' })
    mocks.evaluate.mockResolvedValue('bolsao')
    await applyRecipientSent({ campaign: agentCampaign as never, recipient: recipient({ responsavelId: null }) as never, providerMessageId: 'wamid.b', texto: 'Olá', sentAt })
    expect(mocks.handToAgent).not.toHaveBeenCalled()
    expect(mocks.evaluate).toHaveBeenCalledWith(mocks.conversation!._id, { origem: 'campanha', candidatoId: null })
    expect(mocks.reserve).not.toHaveBeenCalled()
  })

  it('falha ao conferir o agente também cai na regra da carteira', async () => {
    mocks.availability.mockRejectedValue(new Error('ia fora'))
    await applyRecipientSent({ campaign: agentCampaign as never, recipient: recipient({ responsavelId: null }) as never, providerMessageId: 'wamid.c', texto: 'Olá', sentAt })
    expect(mocks.evaluate).toHaveBeenCalledWith(mocks.conversation!._id, { origem: 'campanha', candidatoId: null })
  })

  it('F3: envio Manual numa conversa que espera o cliente por uma campanha "Agente Atendente": a marca sai antes da regra e a reserva vale', async () => {
    mocks.conversation = { _id: new Types.ObjectId(), companyId: COMPANY, responsavelId: null, agente: { status: 'atendendo', sessionId: null, campanhaId: new Types.ObjectId() } }
    const manual = { ...campaign, alocacao: { modo: 'manual', vendedores: [SELLER], reservaHoras: 6 } }
    await applyRecipientSent({ campaign: manual as never, recipient: recipient() as never, providerMessageId: 'wamid.e', texto: 'Olá', sentAt })
    expect(mocks.releaseHandover).toHaveBeenCalledWith(String(COMPANY), mocks.conversation!._id)
    expect(mocks.releaseHandover.mock.invocationCallOrder[0]!).toBeLessThan(mocks.evaluate.mock.invocationCallOrder[0]!)
    expect(mocks.reserve).toHaveBeenCalledWith(mocks.conversation!._id, { userId: String(SELLER), campanhaId: campaign._id, horas: 6 })
  })

  it('F3: devolução manual (sem campanha na marca) não é tirada pelo envio de outra campanha', async () => {
    mocks.conversation = { _id: new Types.ObjectId(), companyId: COMPANY, responsavelId: null, agente: { status: 'atendendo', sessionId: null, campanhaId: null } }
    await applyRecipientSent({ campaign: campaign as never, recipient: recipient() as never, providerMessageId: 'wamid.f', texto: 'Olá', sentAt })
    expect(mocks.releaseHandover).not.toHaveBeenCalled()
  })

  it('conversa que já tem responsável não é tirada de ninguém', async () => {
    mocks.conversation = { _id: new Types.ObjectId(), companyId: COMPANY, responsavelId: new Types.ObjectId() }
    await applyRecipientSent({ campaign: agentCampaign as never, recipient: recipient({ responsavelId: null }) as never, providerMessageId: 'wamid.d', texto: 'Olá', sentAt })
    expect(mocks.handToAgent).not.toHaveBeenCalled()
    expect(mocks.evaluate).not.toHaveBeenCalled()
  })
})
