import { beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica (entrada em Prospecção; o agente atua em Prospecção e Lead).
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../../helpers/funnel-board')).funnelBoardServiceMock())
vi.mock('@/features/company-plan/services/plan-limits', async () => (await import('../../../helpers/plan-limits')).planLimitsMock())
import { Types } from 'mongoose'

/**
 * ZC-90, fluxo combinado: disparo "Agente Atendente" → resposta do cliente pelo RECEBIMENTO real (`deliverInbound`:
 * mensagem, atribuição à campanha, agente, regra da carteira) → atendimento → passagem. Regras reais de marcação
 * (`handToAgentForCampaign`), atribuição da resposta (`recordCampaignReply`), abertura do atendimento
 * (`handleInboundForAgent`/`openSession`), regra da carteira (`evaluateConversationOwner`), reserva da campanha e lead da
 * campanha. Dublês só nas fronteiras: banco em memória, configuração do agente, IA, elegibilidade do vendedor,
 * mensagens ao cliente e eventos.
 */

type Doc = Record<string, unknown>

const mocks = vi.hoisted(() => ({
  db: {} as Record<string, unknown>,
  agentOn: true,
  eligible: true,
  /** Falhas a provocar: consulta da IA ao abrir o atendimento e gravações que tiram a espera do agente. */
  aiFails: 0,
  releaseWriteFails: 0,
  /** Falha na gravação do resumo da conversa, entre gravar a mensagem e ligá-la à campanha. */
  summaryWriteFails: 0,
  replySummaryFails: 0,
  ineligible: new Set<string>(),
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
vi.mock('@/lib/db/models/Campaign', () => ({ get Campaign() { return mocks.db.campaigns } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: () => ({ select: () => ({ lean: async () => [{ _id: COMPANY }] }) }) } }))
vi.mock('@/features/conversations/services/conversation-events', () => ({
  publishToConversation: vi.fn(),
  publishConversationUpdated: vi.fn(),
  publishConversationOwnership: vi.fn(),
  recordConversationEvent: vi.fn(),
  incrementUnread: vi.fn(),
}))
vi.mock('@/features/whatsapp/inbound/routing', () => ({
  upsertWithRetry: (fn: () => unknown) => fn(),
  // A conversa do contato no número (já existe: o disparo a criou).
  routeInboundInCompany: async () => ({
    conversation: { ...(mocks.db.conversations as { docs: Doc[] }).docs[0]! },
    contact: { _id: CONTACT, clientId: CLIENT },
    roteamento: { motivo: 'numero_da_empresa' },
  }),
}))
// ZC-93: Marketing desligado, como nasce em toda empresa.
vi.mock('@/features/marketing/services/settings-service', () => ({ isCollectionEnabled: async () => false }))
vi.mock('@/features/whatsapp/services/opt-out-service', () => ({ applyOptOut: vi.fn(), optOutOrigin: vi.fn(), priceContextFor: async () => null }))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: vi.fn(async () => ({ status: 'sent', providerMessageId: 'wamid.sys' })) }))
vi.mock('@/features/funnel/services/lead-automation', () => ({ onInboundMessage: vi.fn(async () => ({ lead: null, created: false })) }))
vi.mock('@/features/conversations/services/message-media-service', () => ({ downloadInboundMedia: vi.fn() }))
vi.mock('@/features/conversations/services/transcription-service', () => ({ initialTranscription: vi.fn(), transcribeInboundAudio: vi.fn() }))
vi.mock('@/features/sales-agent/services/settings-service', () => ({
  loadSalesAgentSettings: async () => ({ ativo: mocks.agentOn, config: { assuntos: { robo: { ignorar: false, confirmarIa: false } }, geral: { nome: 'Ana' }, oportunidades: { grupoControle: 0 } } }),
  salesAgentAiAvailability: async () => {
    if (mocks.aiFails > 0) {
      mocks.aiFails -= 1
      throw new Error('IA fora do ar')
    }
    return { available: true }
  },
}))
vi.mock('@/features/sales-agent/services/context-service', () => ({
  openLeadFor: async () => (mocks.db.leads as { docs: Doc[] }).docs.find((lead) => lead.emAndamento) ?? null,
  segmentFor: async () => 'prospect',
  buildAgentContext: vi.fn(),
}))
vi.mock('@/features/conversations/services/contact-opt-out', () => ({ isOptedOut: async () => false }))
vi.mock('@/features/sales-agent/services/agent-messages', () => ({ sendAgentMessages: vi.fn() }))
vi.mock('@/features/ai/server/summary', () => ({ summarizeLine: async () => 'Quer falar com um vendedor' }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async (ids: string[]) => new Map(ids.map((id) => [id, 'Carla Souza'])) }))
vi.mock('@/features/clients/services/purchase-status-service', () => ({ getPurchaseRules: async () => ({}), clientPurchaseStatus: () => ({ status: 'ativo' }) }))
vi.mock('@/features/conversations/services/seller-eligibility', () => ({ isEligibleSeller: async (_companyId: string, sellerId: string) => mocks.eligible && !mocks.ineligible.has(String(sellerId)) }))
vi.mock('@/features/portfolios/services/effective-seller', () => ({ coverageProvisorioFor: async () => null }))
vi.mock('@/features/funnel/services/lead-access', () => ({ recordLeadEvent: vi.fn(), publishLeadAssigned: vi.fn() }))
// Como o real: reaproveita o lead em andamento do cliente (de outra campanha, inclusive).
vi.mock('@/features/funnel/services/lead-creation-service', () => ({
  createLead: async (input: Doc) => {
    const leads = (mocks.db.leads as { docs: Doc[] }).docs
    const open = leads.find((lead) => lead.emAndamento && String(lead.clientId) === String(input.clientId))
    if (open) return { lead: open, created: false }
    const lead = { _id: new Types.ObjectId(), companyId: input.companyId, clientId: input.clientId, etapa: input.etapa, responsavelId: input.responsavelId, campanhaOrigemId: input.campanhaOrigemId, emAndamento: true }
    leads.push(lead)
    return { lead, created: true }
  },
}))

import { applyUpdate } from '../../../helpers/mongo-memory'
import { matchesFilter, sortDocs } from '../../../helpers/mongo-filter'
import { applyRecipientSent } from '@/features/campaigns/dispatch/recipient-sent'
import { deliverInbound, type InboundTarget } from '@/features/whatsapp/inbound/inbound-service'
import { runPendingInboundRouting } from '@/features/whatsapp/inbound/inbound-routing'
import { applyOptOut } from '@/features/whatsapp/services/opt-out-service'
import { consumeQuota, releaseQuota } from '@/features/company-plan/services/plan-limits'
import { resumeInboundRouting } from '@/features/whatsapp/inbound/inbound-routing'
import { sendOutbound } from '@/features/whatsapp/outbound'
import { handoffToSeller } from '@/features/sales-agent/services/handoff-service'

/** Coleção em memória SEM `structuredClone` (preserva os ObjectId que os serviços regravam em filtros). */
function collection(initial: Doc[] = [], unique: string[] = []) {
  const docs: Doc[] = initial.map((doc) => ({ ...doc }))
  // Ordenação como o Mongo (`sort`), para o "mais recente" das consultas valer.
  let order: Record<string, 1 | -1> | null = null
  const sorted = () => (order ? sortDocs(docs, order) : docs)
  const query = (value: () => unknown) => {
    const q = { select: () => q, sort: (value: Record<string, 1 | -1>) => ((order = value), q), limit: () => q, lean: async () => { try { return value() } finally { order = null } } }
    return q
  }
  const first = (filter: Doc) => sorted().find((doc) => matchesFilter(doc, filter))
  return {
    docs,
    find: (filter: Doc = {}) => query(() => sorted().filter((doc) => matchesFilter(doc, filter)).map((doc) => ({ ...doc }))),
    findOne: (filter: Doc = {}) => query(() => (first(filter) ? { ...first(filter)! } : null)),
    findById: (id: unknown) => query(() => (first({ _id: id }) ? { ...first({ _id: id })! } : null)),
    exists: async (filter: Doc) => (first(filter) ? { _id: first(filter)!._id } : null),
    findOneAndUpdate: (filter: Doc, update: Doc, options: { upsert?: boolean } = {}) =>
      query(() => {
        const doc = first(filter)
        if (!doc) {
          if (!options.upsert) return null
          const created: Doc = { _id: new Types.ObjectId() }
          applyUpdate(created, update, true)
          docs.push(created)
          return { ...created }
        }
        applyUpdate(doc, update)
        return { ...doc }
      }),
    updateOne: async (filter: Doc, update: Doc) => {
      const doc = first(filter)
      if (doc) applyUpdate(doc, update)
      return { modifiedCount: doc ? 1 : 0, matchedCount: doc ? 1 : 0 }
    },
    updateMany: async (filter: Doc, update: Doc) => {
      const found = docs.filter((doc) => matchesFilter(doc, filter))
      for (const doc of found) applyUpdate(doc, update)
      return { modifiedCount: found.length }
    },
    create: async (input: Doc) => {
      // Índice único (como o do Mongo): mesmo valor não nulo recusa com o código 11000.
      for (const key of unique) if (input[key] != null && docs.some((doc) => String(doc[key]) === String(input[key]))) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
      const doc = { _id: new Types.ObjectId(), ...input }
      docs.push(doc)
      return { ...doc, toObject: () => ({ ...doc }) }
    },
  }
}

const COMPANY = new Types.ObjectId()
const SELLER = new Types.ObjectId()
const ROUND_ROBIN = new Types.ObjectId()
const CLIENT = new Types.ObjectId()
const CONTACT = new Types.ObjectId()
const NUMBER = new Types.ObjectId()
const agentCampaign = (over: Doc = {}) => ({ _id: new Types.ObjectId(), companyId: COMPANY, whatsappNumberId: NUMBER, template: { templateId: 't1', nome: 'promo', idioma: 'pt_BR' }, alocacao: { modo: 'agente', vendedores: [], reservaHoras: 24 }, ...over })
const db = () => mocks.db as Record<'conversations' | 'messages' | 'clients' | 'leads' | 'sessions' | 'recipients', ReturnType<typeof collection>>
const conversationDoc = () => db().conversations.docs[0]!
const leadDoc = () => db().leads.docs[0]!
const target: InboundTarget = { companyId: COMPANY, numberId: NUMBER, canal: 'meta', channelRef: 'P1', confirmacaoLeitura: 'nao_enviar', markRead: async () => {}, criaLeads: true, downloadMedia: false }

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(mocks, { agentOn: true, eligible: true, aiFails: 0, releaseWriteFails: 0, summaryWriteFails: 0, replySummaryFails: 0, ineligible: new Set<string>() })
  const conversations = collection([{ _id: new Types.ObjectId(), companyId: COMPANY, contactId: CONTACT, clientId: CLIENT, filialId: null, whatsappNumberId: NUMBER, responsavelId: null, bolsaoDesde: new Date('2026-12-01T12:00:00Z'), bolsaoMotivo: 'sem_vendedor', agente: null, naoLidas: [] }])
  // Falha transitória da gravação que tira a espera do agente (`releaseReturnedConversation`).
  const findOneAndUpdate = conversations.findOneAndUpdate
  conversations.findOneAndUpdate = (filter: Doc, update: Doc, options?: { upsert?: boolean }) => {
    if (mocks.releaseWriteFails > 0 && (update.$set as Doc | undefined)?.agente === null && 'agente.sessionId' in filter) {
      mocks.releaseWriteFails -= 1
      return { select: () => ({}), sort: () => ({}), limit: () => ({}), lean: async () => { throw new Error('escrita recusada') } } as never
    }
    return findOneAndUpdate(filter, update, options)
  }
  const updateOne = conversations.updateOne
  conversations.updateOne = async (filter: Doc, update: Doc) => {
    if (mocks.summaryWriteFails > 0 && (update.$set as Doc | undefined)?.vez === 'nos') {
      mocks.summaryWriteFails -= 1
      throw new Error('banco instável')
    }
    // Resumo da conversa depois da confirmação de descadastro (a Meta já aceitou o envio).
    if (mocks.replySummaryFails > 0 && (update.$set as Doc | undefined)?.vez === 'cliente') {
      mocks.replySummaryFails -= 1
      throw new Error('banco instável')
    }
    return updateOne(filter, update)
  }
  mocks.db = {
    conversations,
    messages: collection(),
    clients: collection([{ _id: CLIENT, companyId: COMPANY, filialId: null, vendedorId: SELLER, optOut: false }]),
    leads: collection(),
    sessions: collection([], ['aberturaMensagemId']),
    recipients: collection(),
    contacts: collection([{ _id: CONTACT, companyId: COMPANY, clientId: CLIENT, celular: '5541999999999' }]),
    quotes: collection(),
    campaigns: collection(),
  }
})

/** Disparo de uma campanha ao contato (destinatário congelado como no `freezeRecipients`). */
async function dispatch(campaign: Doc, wamid: string, responsavelId: Types.ObjectId | null = null, enviadoEm = new Date(), envioIniciadoEm: Date = enviadoEm) {
  const campaigns = (mocks.db.campaigns as ReturnType<typeof collection>).docs
  if (!campaigns.some((item) => String(item._id) === String(campaign._id))) campaigns.push(campaign)
  const recipient = await db().recipients.create({ companyId: COMPANY, campaignId: campaign._id, clientId: CLIENT, contactId: CONTACT, responsavelId, leadId: null, status: 'enviado', providerMessageId: wamid, enviadoEm, envioIniciadoEm, respondeuEm: null })
  await applyRecipientSent({ campaign: campaign as never, recipient: recipient as never, providerMessageId: wamid, texto: 'Olá Ana', sentAt: new Date() })
}

/** Resposta do cliente citando o template, pelo recebimento real. */
const reply = (wamid: string | null, id = 'wamid.reply', texto = 'Quero saber mais', receivedAt = new Date(), arrivedAt?: Date) =>
  deliverInbound(target, { from: '5541999999999', displayName: 'Ana' }, { channelMessageId: id, receivedAt, tipo: 'text', conteudo: { texto, ...(wamid ? { citacao: { canalMessageId: wamid } } : {}) }, buttonPayload: null, optOutText: texto, reaction: null, ...(arrivedAt ? { arrivedAt } : {}) })
/** Roda `fn` com o relógio parado em `at` (só `Date`). */
async function at<T>(time: number, fn: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(time)
  try {
    return await fn()
  } finally {
    vi.useRealTimers()
  }
}
const inboundMessage = () => db().messages.docs.find((item) => item.direcao === 'entrada')!
/** Rotina rodando depois da janela de 1 min das mensagens recentes. */
const later = () => new Date(Date.now() + 5 * 60_000)

const handoff = () => {
  const session = db().sessions.docs[0]!
  return handoffToSeller({ session: { ...session, status: 'ativo', segmento: 'prospect', grupo: 'jogadas', qualificacao: [], considerados: [], escolhidos: [], jogadas: [], quoteId: null } as never, conversation: { ...conversationDoc() } as never, motivo: 'pediu_pessoa', assunto: null, agentName: 'Ana', considerados: [], frota: [] })
}

describe('campanha "Agente Atendente": disparo → resposta → agente', () => {
  it('o envio deixa a conversa com o agente (sai do Bolsão, sem responsável) e o lead sem responsável', async () => {
    const campaign = agentCampaign()
    await dispatch(campaign, 'wamid.tpl')
    expect(conversationDoc()).toMatchObject({ responsavelId: null, bolsaoDesde: null, bolsaoMotivo: null, agente: { status: 'atendendo', sessionId: null } })
    expect(String((conversationDoc().agente as Doc).campanhaId)).toBe(String(campaign._id))
    expect(leadDoc()).toMatchObject({ responsavelId: null, etapa: 'prospeccao', campanhaOrigemId: campaign._id })
    expect(conversationDoc().reservaCampanha).toBeUndefined()
  })

  it('F6: a resposta recebida abre o atendimento COM a campanha; a passagem leva a conversa e o lead ao vendedor', async () => {
    const campaign = agentCampaign()
    await dispatch(campaign, 'wamid.tpl')
    expect(await reply('wamid.tpl')).toBe('processada')
    const session = db().sessions.docs[0]!
    expect(String(session.campanhaId)).toBe(String(campaign._id))
    expect(String((conversationDoc().agente as Doc).sessionId)).toBe(String(session._id))
    expect(db().messages.docs.find((message) => message.direcao === 'entrada')).toMatchObject({ encaminhamento: 'feito' })

    expect((await handoff()).destino).toBe('vendedor')
    expect(String(conversationDoc().responsavelId)).toBe(String(SELLER))
    expect(String(leadDoc().responsavelId)).toBe(String(SELLER))
  })

  it('passagem ao Bolsão (vendedor inelegível): a conversa vai ao Bolsão e o lead continua sem responsável', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    await reply('wamid.tpl')
    mocks.eligible = false
    expect((await handoff()).destino).toBe('bolsao')
    expect(conversationDoc().responsavelId ?? null).toBeNull()
    expect(conversationDoc().bolsaoDesde).toBeInstanceOf(Date)
    expect(leadDoc().responsavelId).toBeNull()
  })

  it('F1: duas campanhas "Agente Atendente" com o MESMO lead: a resposta à segunda passa o lead reaproveitado ao vendedor', async () => {
    const first = agentCampaign()
    const second = agentCampaign()
    await dispatch(first, 'wamid.a')
    await dispatch(second, 'wamid.b')
    expect(db().leads.docs).toHaveLength(1)
    expect(String(leadDoc().campanhaOrigemId)).toBe(String(first._id))
    await reply('wamid.b')
    expect(String(db().sessions.docs[0]!.campanhaId)).toBe(String(second._id))
    await handoff()
    expect(String(leadDoc().responsavelId)).toBe(String(SELLER))
  })

  it('agente desligado depois do disparo: a resposta recebida cai na carteira, com a conversa e o lead para o vendedor', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    mocks.agentOn = false
    expect(await reply('wamid.tpl')).toBe('processada')
    expect(conversationDoc().agente).toBeNull()
    expect(String(conversationDoc().responsavelId)).toBe(String(SELLER))
    expect(String(leadDoc().responsavelId)).toBe(String(SELLER))
    expect(db().sessions.docs).toHaveLength(0)
  })

  it('F2: IA e a escrita que tira a espera falham; a mensagem fica pendente e a reentrega entrega a conversa à carteira', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    mocks.aiFails = 1
    mocks.releaseWriteFails = 3
    expect(await reply('wamid.tpl')).toBe('processada')
    expect(conversationDoc()).toMatchObject({ responsavelId: null, agente: { status: 'atendendo', sessionId: null } })
    expect(db().messages.docs.find((message) => message.direcao === 'entrada')).toMatchObject({ encaminhamento: 'encaminhar' })

    // Reentrega do mesmo evento: a mensagem não duplica e o encaminhamento é retomado (o agente atende ou a carteira decide).
    mocks.agentOn = false
    expect(await reply('wamid.tpl')).toBe('processada')
    expect(db().messages.docs.filter((message) => message.direcao === 'entrada')).toHaveLength(1)
    expect(conversationDoc().agente).toBeNull()
    expect(String(conversationDoc().responsavelId)).toBe(String(SELLER))
    expect(db().messages.docs.find((message) => message.direcao === 'entrada')).toMatchObject({ encaminhamento: 'feito' })
    // Já encaminhada: uma nova reentrega é só duplicada.
    expect(await reply('wamid.tpl')).toBe('duplicada')
  })

  it('F2 (rodada 3): sem reentrega, a rotina retoma a pendência e entrega a conversa à carteira', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    mocks.aiFails = 1
    mocks.releaseWriteFails = 3
    await reply('wamid.tpl')
    expect(conversationDoc()).toMatchObject({ responsavelId: null, agente: { status: 'atendendo', sessionId: null } })
    // Mensagem recente: a entrega em andamento ainda pode terminar sozinha, a rotina não mexe.
    expect(await runPendingInboundRouting(new Date())).toBe('Mensagens encaminhadas: 0; ainda pendentes: 0')
    mocks.agentOn = false
    expect(await runPendingInboundRouting(new Date(Date.now() + 120_000))).toBe('Mensagens encaminhadas: 1; ainda pendentes: 0')
    expect(conversationDoc().agente).toBeNull()
    expect(String(conversationDoc().responsavelId)).toBe(String(SELLER))
    expect(db().messages.docs.find((message) => message.direcao === 'entrada')).toMatchObject({ encaminhamento: 'feito' })
  })

  it('F9: falha entre gravar a mensagem e ligá-la à campanha; a retomada liga à campanha ANTES de abrir o atendimento', async () => {
    const campaign = agentCampaign()
    await dispatch(campaign, 'wamid.tpl')
    mocks.summaryWriteFails = 1
    await expect(reply('wamid.tpl')).rejects.toThrow('banco instável')
    const message = () => db().messages.docs.find((item) => item.direcao === 'entrada')!
    // A falha foi antes até do descadastro: a retomada começa por ele.
    expect(message()).toMatchObject({ encaminhamento: 'descadastro', encaminhamentoReserva: null })
    expect(message().campanhaId ?? null).toBeNull()
    expect(db().sessions.docs).toHaveLength(0)
    // Reentrega (ou a rotina, que segue o mesmo caminho): atribui à campanha e só então o agente abre o atendimento.
    expect(await reply('wamid.tpl')).toBe('processada')
    expect(String(message().campanhaId)).toBe(String(campaign._id))
    expect(String(db().sessions.docs[0]!.campanhaId)).toBe(String(campaign._id))
    expect(message()).toMatchObject({ encaminhamento: 'feito' })
  })

  it('F11: "me descadastre" com falha logo após gravar a mensagem; a rotina, sem reentrega, aplica o descadastro antes de encerrar', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    mocks.summaryWriteFails = 1
    await expect(reply('wamid.tpl', 'wamid.sair', 'SAIR')).rejects.toThrow('banco instável')
    expect(applyOptOut).not.toHaveBeenCalled()
    expect(inboundMessage()).toMatchObject({ encaminhamento: 'descadastro' })
    expect(await runPendingInboundRouting(later())).toBe('Mensagens encaminhadas: 1; ainda pendentes: 0')
    expect(applyOptOut).toHaveBeenCalledTimes(1)
    expect(applyOptOut).toHaveBeenCalledWith(expect.objectContaining({ kind: expect.any(String), messageId: inboundMessage()._id }))
    expect(db().messages.docs.some((item) => item.autor === 'sistema')).toBe(true)
    // Descadastro: o agente não atende; a espera sai e a carteira decide.
    expect(db().sessions.docs).toHaveLength(0)
    expect(conversationDoc().agente).toBeNull()
    expect(inboundMessage()).toMatchObject({ encaminhamento: 'feito' })
  })

  it('F12: resposta sem citação à campanha A retomada depois do envio da B continua sendo de A', async () => {
    const first = agentCampaign()
    const second = agentCampaign()
    const t0 = Date.now()
    await dispatch(first, 'wamid.a', null, new Date(t0 - 60_000))
    mocks.summaryWriteFails = 1
    await expect(reply(null, 'wamid.r', 'Quero saber mais', new Date(t0))).rejects.toThrow('banco instável')
    await dispatch(second, 'wamid.b', null, new Date(t0 + 60_000))
    await runPendingInboundRouting(later())
    expect(String(inboundMessage().campanhaId)).toBe(String(first._id))
    expect(String(db().sessions.docs[0]!.campanhaId)).toBe(String(first._id))
    expect(db().recipients.docs.find((item) => String(item.campaignId) === String(second._id))!.respondeuEm).toBeNull()
  })

  it('F13: rotina e reentrega ao mesmo tempo: um único atendimento e um único consumo da cota', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    mocks.aiFails = 1
    mocks.releaseWriteFails = 3
    await reply('wamid.tpl')
    expect(inboundMessage()).toMatchObject({ encaminhamento: 'encaminhar', encaminhamentoReserva: null })
    vi.mocked(consumeQuota).mockClear()
    vi.mocked(releaseQuota).mockClear()
    await Promise.all([runPendingInboundRouting(later()), reply('wamid.tpl'), reply('wamid.tpl')])
    expect(db().sessions.docs).toHaveLength(1)
    // A rotina roda com o relógio 5 min à frente (a reserva das reentregas já venceu para ela): quem esbarra no índice
    // único da abertura devolve a cota — consumo líquido de uma conversa.
    expect(vi.mocked(consumeQuota).mock.calls.length - vi.mocked(releaseQuota).mock.calls.length).toBe(1)
    expect(inboundMessage()).toMatchObject({ encaminhamento: 'feito', encaminhamentoReserva: null })
  })

  it('F13 (rodada 5): executor suspenso depois de consumir a cota volta após outro concluir: um único atendimento, cota líquida 1', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    mocks.aiFails = 1
    mocks.releaseWriteFails = 3
    await reply('wamid.tpl')
    vi.mocked(consumeQuota).mockClear()
    let resume!: () => void
    const gate = new Promise<void>((resolve) => (resume = resolve))
    vi.mocked(consumeQuota).mockImplementationOnce(async (companyId: string) => {
      await gate
      return { companyId, items: [] } as never
    })
    // 1º executor: toma a reserva, consome a cota e fica preso antes de abrir o atendimento.
    const first = resumeInboundRouting(inboundMessage() as never, new Date())
    await vi.waitFor(() => expect(consumeQuota).toHaveBeenCalledTimes(1))
    // A reserva dele vence; a rotina toma a mensagem e conclui o atendimento.
    expect(await runPendingInboundRouting(later())).toBe('Mensagens encaminhadas: 1; ainda pendentes: 0')
    expect(db().sessions.docs).toHaveLength(1)
    // O 1º volta: não abre outro atendimento e devolve a cota.
    resume()
    expect(await first).toBe(false)
    expect(db().sessions.docs).toHaveLength(1)
    expect(consumeQuota).toHaveBeenCalledTimes(2)
    expect(releaseQuota).toHaveBeenCalledTimes(1)
    expect(inboundMessage()).toMatchObject({ encaminhamento: 'feito' })
  })

  it('F14: resposta da Meta (segundos inteiros) no mesmo segundo do envio sem citação fica com essa campanha', async () => {
    const earlier = agentCampaign()
    const same = agentCampaign()
    const second = Math.floor(Date.now() / 1000) * 1000
    await dispatch(earlier, 'wamid.old', null, new Date(second - 3_600_000))
    await dispatch(same, 'wamid.same', null, new Date(second + 250))
    // O CRM recebe a resposta às :00.900 (depois do envio); a Meta informa :00.000.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(second + 900)
    try {
      await reply(null, 'wamid.r', 'Quero saber mais', new Date(second))
    } finally {
      vi.useRealTimers()
    }
    expect(String(inboundMessage().campanhaId)).toBe(String(same._id))
    expect(String(db().sessions.docs[0]!.campanhaId)).toBe(String(same._id))
  })

  it('F15: a Meta aceita a confirmação de SAIR e o resumo da conversa falha; a retomada não reenvia nem duplica a saída', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    mocks.replySummaryFails = 1
    await expect(reply('wamid.tpl', 'wamid.sair', 'SAIR')).rejects.toThrow('banco instável')
    expect(sendOutbound).toHaveBeenCalledTimes(1)
    expect(inboundMessage()).toMatchObject({ encaminhamento: 'descadastro' })
    expect(await runPendingInboundRouting(later())).toBe('Mensagens encaminhadas: 1; ainda pendentes: 0')
    expect(sendOutbound).toHaveBeenCalledTimes(1)
    // Saídas de texto do sistema (o template da campanha é outra).
    const outs = db().messages.docs.filter((item) => item.autor === 'sistema' && item.tipo === 'text')
    expect(outs).toHaveLength(1)
    expect(outs[0]).toMatchObject({ status: 'enviada', idempotencyKey: `optout-confirm:${String(inboundMessage()._id)}` })
  })

  it('F18: no mesmo segundo, envio depois de o CRM receber a resposta não entra na atribuição retomada', async () => {
    const before = agentCampaign()
    const after = agentCampaign()
    const second = Math.floor(Date.now() / 1000) * 1000
    await dispatch(before, 'wamid.before', null, new Date(second + 100))
    mocks.summaryWriteFails = 1
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(second + 300)
    try {
      await expect(reply(null, 'wamid.r', 'Quero saber mais', new Date(second))).rejects.toThrow('banco instável')
    } finally {
      vi.useRealTimers()
    }
    await dispatch(after, 'wamid.after', null, new Date(second + 700))
    await runPendingInboundRouting(later())
    expect(String(inboundMessage().campanhaId)).toBe(String(before._id))
    expect(db().recipients.docs.find((item) => String(item.campaignId) === String(after._id))!.respondeuEm).toBeNull()
  })

  it('F17 (rodada 7): entrada da Meta no mesmo segundo, depois da confirmação: a retomada não sobrescreve a prévia', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    const second = Math.floor(Date.now() / 1000) * 1000 + 5_000
    mocks.replySummaryFails = 1
    await at(second + 300, () => expect(reply('wamid.tpl', 'wamid.sair', 'SAIR', new Date(second))).rejects.toThrow('banco instável'))
    // Nova mensagem do cliente chega às :00.800; a Meta informa :00.000 (antes da confirmação das :00.300).
    await at(second + 800, () => reply(null, 'wamid.oi', 'Oi, ainda estou aqui', new Date(second)))
    await runPendingInboundRouting(later())
    expect(conversationDoc()).toMatchObject({ ultimaMensagemPrevia: 'Oi, ainda estou aqui', vez: 'nos' })
  })

  it('F18: disparo intercalado entre a chegada da resposta e a gravação dela não entra na atribuição', async () => {
    const answered = agentCampaign()
    const later_ = agentCampaign()
    const second = Math.floor(Date.now() / 1000) * 1000 + 5_000
    await dispatch(answered, 'wamid.a', null, new Date(second - 60_000))
    await dispatch(later_, 'wamid.b', null, new Date(second + 700))
    mocks.summaryWriteFails = 1
    // Chegou ao webhook às :00.300; só é gravada às :00.850 (depois do envio de B às :00.700).
    await at(second + 850, () => expect(reply(null, 'wamid.r', 'Quero saber mais', new Date(second), new Date(second + 300))).rejects.toThrow('banco instável'))
    expect((inboundMessage().recebidaEm as Date).getTime()).toBe(second + 300)
    await runPendingInboundRouting(later())
    expect(String(inboundMessage().campanhaId)).toBe(String(answered._id))
    expect(db().recipients.docs.find((item) => String(item.campaignId) === String(later_._id))!.respondeuEm).toBeNull()
  })

  it('F20: aceite antes da resposta e gravação do envio depois dela: a resposta fica com essa campanha', async () => {
    const accepted = agentCampaign()
    const second = Math.floor(Date.now() / 1000) * 1000 + 5_000
    // Tentativa iniciada às :00.100; `enviadoEm` só gravado às :00.700, depois da resposta (chegada :00.300).
    await dispatch(accepted, 'wamid.a', null, new Date(second + 700), new Date(second + 100))
    await at(second + 300, () => reply(null, 'wamid.r', 'Quero saber mais', new Date(second)))
    expect(String(inboundMessage().campanhaId)).toBe(String(accepted._id))
  })

  it('F16: a confirmação foi lida antes da retomada: o status "lida" fica e nada é reenviado', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    mocks.replySummaryFails = 1
    await expect(reply('wamid.tpl', 'wamid.sair', 'SAIR')).rejects.toThrow('banco instável')
    const confirmation = () => db().messages.docs.find((item) => item.autor === 'sistema' && item.tipo === 'text')!
    confirmation().status = 'lida'
    expect(await runPendingInboundRouting(later())).toBe('Mensagens encaminhadas: 1; ainda pendentes: 0')
    expect(confirmation().status).toBe('lida')
    expect(sendOutbound).toHaveBeenCalledTimes(1)
  })

  it('F16: a tentativa que falhou (status "falha") é refeita com a mesma chave e passa a "enviada"', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    vi.mocked(sendOutbound).mockResolvedValueOnce({ status: 'failed', errorCode: 'X', errorMessage: 'falhou', retryable: true } as never)
    mocks.replySummaryFails = 1
    await expect(reply('wamid.tpl', 'wamid.sair', 'SAIR')).rejects.toThrow('banco instável')
    const confirmation = () => db().messages.docs.find((item) => item.autor === 'sistema' && item.tipo === 'text')!
    expect(confirmation().status).toBe('falha')
    await runPendingInboundRouting(later())
    expect(confirmation().status).toBe('enviada')
    expect(vi.mocked(sendOutbound).mock.calls.map(([input]) => input.idempotencyKey)).toEqual([confirmation().idempotencyKey, confirmation().idempotencyKey])
  })

  it('F17: retomada depois de uma mensagem nova não volta o resumo nem o último envio da conversa', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    mocks.replySummaryFails = 1
    await expect(reply('wamid.tpl', 'wamid.sair', 'SAIR')).rejects.toThrow('banco instável')
    const newer = new Date(Date.now() + 60_000)
    await reply(null, 'wamid.oi', 'Oi, tudo bem?', newer)
    const outbound = new Date(Date.now() + 120_000)
    conversationDoc().ultimoOutboundEm = outbound
    await runPendingInboundRouting(later())
    expect(conversationDoc()).toMatchObject({ ultimaMensagemPrevia: 'Oi, tudo bem?', vez: 'nos' })
    expect((conversationDoc().ultimaMensagemEm as Date).getTime()).toBe(newer.getTime())
    expect((conversationDoc().ultimoOutboundEm as Date).getTime()).toBe(outbound.getTime())
  })

  it('F13: reserva vencida de um executor que caiu: a rotina retoma', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    mocks.aiFails = 1
    mocks.releaseWriteFails = 3
    await reply('wamid.tpl')
    Object.assign(inboundMessage(), { encaminhamentoReserva: { token: 'outro', ate: new Date(Date.now() + 60_000) } })
    expect(await runPendingInboundRouting(later())).toBe('Mensagens encaminhadas: 1; ainda pendentes: 0')
    expect(db().sessions.docs).toHaveLength(1)
  })

  it('F10: campanha Manual que reaproveitou um lead sem responsável não o atribui quando a resposta cai na carteira', async () => {
    db().leads.docs.push({ _id: new Types.ObjectId(), companyId: COMPANY, clientId: CLIENT, etapa: 'lead', responsavelId: null, campanhaOrigemId: null, emAndamento: true })
    mocks.ineligible.add(String(ROUND_ROBIN))
    const manual = agentCampaign({ alocacao: { modo: 'manual', vendedores: [ROUND_ROBIN], reservaHoras: 6 } })
    await dispatch(manual, 'wamid.manual', ROUND_ROBIN)
    expect(conversationDoc().bolsaoDesde).toBeInstanceOf(Date)
    expect(String(db().recipients.docs[0]!.leadId)).toBe(String(leadDoc()._id))
    mocks.agentOn = false
    await reply('wamid.manual')
    expect(String(conversationDoc().responsavelId)).toBe(String(SELLER))
    expect(leadDoc().responsavelId).toBeNull()
  })

  it('F3: um envio Manual depois do "Agente Atendente" tira a espera da campanha anterior e reserva ao vendedor do rodízio', async () => {
    await dispatch(agentCampaign(), 'wamid.tpl')
    const manual = agentCampaign({ alocacao: { modo: 'manual', vendedores: [ROUND_ROBIN], reservaHoras: 6 } })
    await dispatch(manual, 'wamid.manual', ROUND_ROBIN)
    expect(conversationDoc().agente).toBeNull()
    expect(String(conversationDoc().responsavelId)).toBe(String(ROUND_ROBIN))
    expect(conversationDoc().reservaCampanha).toMatchObject({ horas: 6 })
  })

  it('F7: devolução manual → "Agente Atendente" → Manual: a devolução continua com o agente, sem reserva do rodízio', async () => {
    Object.assign(conversationDoc(), { bolsaoDesde: null, bolsaoMotivo: null, agente: { status: 'atendendo', sessionId: null, motivo: null, desde: new Date(), campanhaId: null } })
    await dispatch(agentCampaign(), 'wamid.tpl')
    expect(conversationDoc().agente).toMatchObject({ status: 'atendendo', sessionId: null, campanhaId: null })
    const manual = agentCampaign({ alocacao: { modo: 'manual', vendedores: [ROUND_ROBIN], reservaHoras: 6 } })
    await dispatch(manual, 'wamid.manual', ROUND_ROBIN)
    expect(conversationDoc().agente).toMatchObject({ status: 'atendendo', sessionId: null, campanhaId: null })
    expect(conversationDoc().responsavelId ?? null).toBeNull()
    expect(conversationDoc().reservaCampanha).toBeUndefined()
  })
})
