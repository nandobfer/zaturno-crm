import { beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica (entrada em Prospecção; o agente atua em Prospecção e Lead).
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../../helpers/funnel-board')).funnelBoardServiceMock())
vi.mock('@/features/company-plan/services/plan-limits', async () => (await import('../../../helpers/plan-limits')).planLimitsMock())
import { Types } from 'mongoose'

/**
 * ZC-90, fluxo combinado: disparo "Agente Atendente" → resposta do cliente → atendimento do agente → passagem, com as
 * regras REAIS de marcação (`handToAgentForCampaign`), atribuição da resposta à campanha (`recordCampaignReply`),
 * abertura do atendimento (`handleInboundForAgent`/`openSession`), regra da carteira (`evaluateConversationOwner`) e
 * lead da campanha (`assignCampaignLeads*`). Dublês só nas fronteiras: banco em memória, configuração do agente, IA,
 * elegibilidade do vendedor, mensagens ao cliente e eventos.
 */

type Doc = Record<string, unknown>

const mocks = vi.hoisted(() => ({
  db: {} as Record<string, unknown>,
  agentOn: true,
  eligible: true,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: vi.fn(), publishToChannels: vi.fn(), userChannel: (id: string) => `private-user-${id}` }))
vi.mock('@/lib/db/models/Conversation', () => ({ get Conversation() { return mocks.db.conversations } }))
vi.mock('@/lib/db/models/Message', () => ({ get Message() { return mocks.db.messages } }))
vi.mock('@/lib/db/models/Client', () => ({ get Client() { return mocks.db.clients } }))
vi.mock('@/lib/db/models/Lead', () => ({ get Lead() { return mocks.db.leads } }))
vi.mock('@/lib/db/models/AgentSession', () => ({ get AgentSession() { return mocks.db.sessions } }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ get CampaignRecipient() { return mocks.db.recipients } }))
vi.mock('@/lib/db/models/Contact', () => ({ get Contact() { return mocks.db.contacts } }))
vi.mock('@/lib/db/models/Quote', () => ({ get Quote() { return mocks.db.quotes } }))
vi.mock('@/features/conversations/services/conversation-events', () => ({
  publishToConversation: vi.fn(),
  publishConversationUpdated: vi.fn(),
  publishConversationOwnership: vi.fn(),
  recordConversationEvent: vi.fn(),
}))
vi.mock('@/features/whatsapp/inbound/routing', () => ({ upsertWithRetry: (fn: () => unknown) => fn() }))
vi.mock('@/features/sales-agent/services/settings-service', () => ({
  loadSalesAgentSettings: async () => ({ ativo: mocks.agentOn, config: { assuntos: { robo: { ignorar: false, confirmarIa: false } }, geral: { nome: 'Ana' }, oportunidades: { grupoControle: 0 } } }),
  salesAgentAiAvailability: async () => ({ available: true }),
}))
vi.mock('@/features/sales-agent/services/context-service', () => ({
  openLeadFor: async () => (mocks.db.leads as ReturnType<typeof collection>).docs.find((lead) => lead.emAndamento) ?? null,
  segmentFor: async () => 'prospect',
  buildAgentContext: vi.fn(),
}))
vi.mock('@/features/conversations/services/contact-opt-out', () => ({ isOptedOut: async () => false }))
vi.mock('@/features/sales-agent/services/agent-messages', () => ({ sendAgentMessages: vi.fn() }))
vi.mock('@/features/ai/server/summary', () => ({ summarizeLine: async () => 'Quer falar com um vendedor' }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async (ids: string[]) => new Map(ids.map((id) => [id, 'Carla Souza'])) }))
vi.mock('@/features/clients/services/purchase-status-service', () => ({ getPurchaseRules: async () => ({}), clientPurchaseStatus: () => ({ status: 'ativo' }) }))
vi.mock('@/features/conversations/services/seller-eligibility', () => ({ isEligibleSeller: async () => mocks.eligible }))
vi.mock('@/features/portfolios/services/effective-seller', () => ({ coverageProvisorioFor: async () => null }))
vi.mock('@/features/funnel/services/lead-access', () => ({ recordLeadEvent: vi.fn(), publishLeadAssigned: vi.fn() }))
vi.mock('@/features/funnel/services/lead-creation-service', () => ({
  createLead: async (input: Doc) => {
    const lead = { _id: new Types.ObjectId(), companyId: input.companyId, clientId: input.clientId, etapa: input.etapa, responsavelId: input.responsavelId, campanhaOrigemId: input.campanhaOrigemId, emAndamento: true }
    ;(mocks.db.leads as ReturnType<typeof collection>).docs.push(lead)
    return { lead, created: true }
  },
}))

import { applyUpdate } from '../../../helpers/mongo-memory'
import { matchesFilter } from '../../../helpers/mongo-filter'
import { applyRecipientSent } from '@/features/campaigns/dispatch/recipient-sent'
import { recordCampaignReply } from '@/features/campaigns/dispatch/reply-attribution'
import { handleInboundForAgent } from '@/features/sales-agent/services/turn-service'
import { handoffToSeller } from '@/features/sales-agent/services/handoff-service'
import { evaluateConversationOwner } from '@/features/conversations/services/conversation-assignment'
import { assignCampaignLeadsOfReply } from '@/features/campaigns/services/campaign-lead-owner'

/** Coleção em memória SEM `structuredClone` (preserva os ObjectId que os serviços regravam em filtros). */
function collection(initial: Doc[] = []) {
  const docs: Doc[] = initial.map((doc) => ({ ...doc }))
  const query = (value: () => unknown) => {
    const q = { select: () => q, sort: () => q, limit: () => q, lean: async () => value() }
    return q
  }
  const first = (filter: Doc) => docs.find((doc) => matchesFilter(doc, filter))
  return {
    docs,
    find: (filter: Doc = {}) => query(() => docs.filter((doc) => matchesFilter(doc, filter)).map((doc) => ({ ...doc }))),
    findOne: (filter: Doc = {}) => query(() => (first(filter) ? { ...first(filter)! } : null)),
    findById: (id: unknown) => query(() => (first({ _id: id }) ? { ...first({ _id: id })! } : null)),
    findOneAndUpdate: (filter: Doc, update: Doc) =>
      query(() => {
        const doc = first(filter)
        if (!doc) return null
        applyUpdate(doc, update)
        return { ...doc }
      }),
    updateOne: async (filter: Doc, update: Doc) => {
      const doc = first(filter)
      if (doc) applyUpdate(doc, update)
      return { modifiedCount: doc ? 1 : 0, matchedCount: doc ? 1 : 0 }
    },
    create: async (input: Doc) => {
      const doc = { _id: new Types.ObjectId(), ...input }
      docs.push(doc)
      return { ...doc, toObject: () => ({ ...doc }) }
    },
  }
}

const COMPANY = new Types.ObjectId()
const SELLER = new Types.ObjectId()
const CLIENT = new Types.ObjectId()
const CONTACT = new Types.ObjectId()
const NUMBER = new Types.ObjectId()
const campaign = { _id: new Types.ObjectId(), companyId: COMPANY, whatsappNumberId: NUMBER, template: { templateId: 't1', nome: 'promo', idioma: 'pt_BR' }, alocacao: { modo: 'agente', vendedores: [], reservaHoras: 24 } }
const SENT_AT = new Date()
const db = () => mocks.db as Record<'conversations' | 'messages' | 'clients' | 'leads' | 'sessions' | 'recipients', ReturnType<typeof collection>>
const conversationDoc = () => db().conversations.docs[0]!
const leadDoc = () => db().leads.docs[0]!

beforeEach(() => {
  vi.clearAllMocks()
  mocks.agentOn = true
  mocks.eligible = true
  const recipient = { _id: new Types.ObjectId(), companyId: COMPANY, campaignId: campaign._id, clientId: CLIENT, contactId: CONTACT, responsavelId: null, leadId: null, status: 'enviado', providerMessageId: 'wamid.tpl', enviadoEm: SENT_AT, respondeuEm: null }
  mocks.db = {
    conversations: collection([{ _id: new Types.ObjectId(), companyId: COMPANY, contactId: CONTACT, clientId: CLIENT, filialId: null, whatsappNumberId: NUMBER, responsavelId: null, bolsaoDesde: new Date('2026-12-01T12:00:00Z'), bolsaoMotivo: 'sem_vendedor', agente: null, naoLidas: [] }]),
    messages: collection(),
    clients: collection([{ _id: CLIENT, companyId: COMPANY, filialId: null, vendedorId: SELLER, optOut: false }]),
    leads: collection(),
    sessions: collection(),
    recipients: collection([recipient]),
    contacts: collection(),
    quotes: collection(),
  }
})

/** Disparo e resposta do cliente citando o template, como o webhook faz: grava a mensagem e liga à campanha. */
async function dispatchAndReply() {
  const recipient = db().recipients.docs[0]!
  await applyRecipientSent({ campaign: campaign as never, recipient: recipient as never, providerMessageId: 'wamid.tpl', texto: 'Olá Ana', sentAt: SENT_AT })
  const message = await db().messages.create({ companyId: COMPANY, conversationId: conversationDoc()._id, direcao: 'entrada', autor: 'cliente', tipo: 'text', conteudo: { texto: 'Quero saber mais', citacao: { canalMessageId: 'wamid.tpl' } }, enviadaEm: new Date() })
  await recordCampaignReply({ companyId: String(COMPANY), contactId: CONTACT, quotedMessageId: 'wamid.tpl', messageId: message._id as Types.ObjectId, at: new Date() })
  return message
}

describe('campanha "Agente Atendente": disparo → resposta → agente', () => {
  it('o envio deixa a conversa com o agente (sai do Bolsão, sem responsável) e o lead sem responsável', async () => {
    await dispatchAndReply()
    expect(conversationDoc()).toMatchObject({ responsavelId: null, bolsaoDesde: null, bolsaoMotivo: null, agente: { status: 'atendendo', sessionId: null } })
    expect(String((conversationDoc().agente as Doc).campanhaId)).toBe(String(campaign._id))
    expect(leadDoc()).toMatchObject({ responsavelId: null, etapa: 'prospeccao', campanhaOrigemId: campaign._id })
    expect(conversationDoc().reservaCampanha).toBeUndefined()
  })

  it('a resposta abre o atendimento do agente com a campanha; a passagem leva a conversa E o lead ao vendedor', async () => {
    const message = await dispatchAndReply()
    expect(await handleInboundForAgent({ ...conversationDoc() } as never, (await db().messages.findById(message._id).lean()) as never)).toBe('agente')
    const session = db().sessions.docs[0]!
    expect(String(session.campanhaId)).toBe(String(campaign._id))
    expect(String((conversationDoc().agente as Doc).sessionId)).toBe(String(session._id))

    const destino = await handoffToSeller({ session: { ...session, status: 'ativo', segmento: 'prospect', grupo: 'jogadas', qualificacao: [], considerados: [], escolhidos: [], jogadas: [], quoteId: null } as never, conversation: { ...conversationDoc() } as never, motivo: 'pediu_pessoa', assunto: null, agentName: 'Ana', considerados: [], frota: [] })
    expect(destino.destino).toBe('vendedor')
    expect(String(conversationDoc().responsavelId)).toBe(String(SELLER))
    expect(String(leadDoc().responsavelId)).toBe(String(SELLER))
  })

  it('passagem ao Bolsão (vendedor inelegível): a conversa vai ao Bolsão e o lead continua sem responsável', async () => {
    const message = await dispatchAndReply()
    await handleInboundForAgent({ ...conversationDoc() } as never, (await db().messages.findById(message._id).lean()) as never)
    mocks.eligible = false
    const session = db().sessions.docs[0]!
    const destino = await handoffToSeller({ session: { ...session, status: 'ativo', segmento: 'prospect', grupo: 'jogadas', qualificacao: [], considerados: [], escolhidos: [], jogadas: [], quoteId: null } as never, conversation: { ...conversationDoc() } as never, motivo: 'pediu_pessoa', assunto: null, agentName: 'Ana', considerados: [], frota: [] })
    expect(destino.destino).toBe('bolsao')
    expect(conversationDoc().responsavelId ?? null).toBeNull()
    expect(conversationDoc().bolsaoDesde).toBeInstanceOf(Date)
    expect(leadDoc().responsavelId).toBeNull()
  })

  it('agente desligado depois do disparo: a espera sai, a regra da carteira dá a conversa ao vendedor e o lead vai junto', async () => {
    const message = await dispatchAndReply()
    mocks.agentOn = false
    // Os passos do webhook quando o agente não atende (inbound-service): agente → regra da carteira → lead da campanha.
    expect(await handleInboundForAgent({ ...conversationDoc() } as never, (await db().messages.findById(message._id).lean()) as never)).toBe('fora')
    expect(conversationDoc().agente).toBeNull()
    await evaluateConversationOwner(conversationDoc()._id as Types.ObjectId, { origem: 'inbound' })
    await assignCampaignLeadsOfReply(String(COMPANY), conversationDoc()._id as Types.ObjectId, message._id as Types.ObjectId)
    expect(String(conversationDoc().responsavelId)).toBe(String(SELLER))
    expect(String(leadDoc().responsavelId)).toBe(String(SELLER))
    expect(db().sessions.docs).toHaveLength(0)
  })

  it('F3: um envio Manual depois do "Agente Atendente" tira a espera da campanha anterior e reserva ao vendedor do rodízio', async () => {
    await dispatchAndReply()
    const manual = { ...campaign, _id: new Types.ObjectId(), alocacao: { modo: 'manual', vendedores: [SELLER], reservaHoras: 6 } }
    const recipient = { ...db().recipients.docs[0]!, _id: new Types.ObjectId(), campaignId: manual._id, responsavelId: SELLER, leadId: new Types.ObjectId() }
    await applyRecipientSent({ campaign: manual as never, recipient: recipient as never, providerMessageId: 'wamid.tpl2', texto: 'Olá de novo', sentAt: new Date() })
    expect(conversationDoc().agente).toBeNull()
    expect(String(conversationDoc().responsavelId)).toBe(String(SELLER))
    expect(conversationDoc().reservaCampanha).toMatchObject({ horas: 6 })
  })
})
