import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  numbers: [] as Array<Record<string, unknown>>,
  companies: [] as Array<Record<string, unknown>>,
  companyFind: vi.fn(),
  exists: vi.fn(),
  route: vi.fn(),
  optOut: vi.fn((): string | null => null),
  send: vi.fn(),
  pending: null as Record<string, unknown> | null,
  stored: {} as Record<string, unknown>,
  collection: vi.fn(async () => false),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }) }))
vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: async () => ({ inboundMediaMode: 'storage' }) }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { find: () => ({ lean: async () => mocks.numbers }) } }))
vi.mock('@/lib/db/models/Company', () => ({
  Company: {
    find: (filter: unknown) => {
      mocks.companyFind(filter)
      return { select: () => ({ lean: async () => mocks.companies }) }
    },
  },
}))
vi.mock('@/lib/db/models/Message', () => ({ Message: { exists: mocks.exists, findOne: (filter: Record<string, unknown>) => ({ select: () => ({ lean: async () => null }), lean: async () => ('encaminhamento' in filter ? mocks.pending : null) }), findById: () => ({ lean: async () => mocks.pending }), findOneAndUpdate: vi.fn((_filter: unknown, update: { $setOnInsert?: Record<string, unknown> }) => ({ lean: async () => (update.$setOnInsert ? { _id: new Types.ObjectId(), ...update.$setOnInsert } : mocks.pending) })), create: vi.fn(async (doc: Record<string, unknown>) => ({ toObject: () => ({ ...doc, _id: new Types.ObjectId() }) })), updateOne: vi.fn(async () => ({ modifiedCount: 1 })) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { updateOne: vi.fn(), findById: () => ({ lean: async () => mocks.stored }) } }))
vi.mock('@/features/whatsapp/inbound/routing', () => ({ routeInboundInCompany: mocks.route }))
vi.mock('@/features/clients/utils/phone', () => ({ canonicalizeChannelNumber: (value: string) => value }))
vi.mock('@/features/conversations/utils/message-text', () => ({ messagePreviewText: () => '', previewKind: () => 'text', reactionPreviewText: () => '' }))
vi.mock('@/features/conversations/services/message-media-service', () => ({ downloadInboundMedia: vi.fn() }))
vi.mock('@/features/conversations/services/transcription-service', () => ({ initialTranscription: vi.fn(), transcribeInboundAudio: vi.fn() }))
vi.mock('@/features/conversations/utils/transcription', () => ({ isTranscribableAudio: () => false }))
vi.mock('@/features/conversations/utils/window', () => ({ WINDOW_MS: 86_400_000 }))
vi.mock('@/features/conversations/utils/opt-out', () => ({ consentReply: vi.fn(), detectOptOut: () => mocks.optOut(), OPT_OUT_CONFIRMATION: 'Pronto, você não recebe mais mensagens.' }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ incrementUnread: vi.fn(), publishConversationUpdated: vi.fn(), publishToConversation: vi.fn(), recordConversationEvent: vi.fn() }))
vi.mock('@/features/funnel/services/lead-automation', () => ({ onInboundMessage: vi.fn(async () => ({ lead: null, created: false })) }))
// ZC-93: Marketing desligado por padrão; a leitura que falha não pode segurar o atendimento.
vi.mock('@/features/marketing/services/settings-service', () => ({ isCollectionEnabled: mocks.collection }))
vi.mock('@/features/marketing/services/attribution-service', async (original) => ({ ...(await original<object>()), associateOrigin: vi.fn(async () => null) }))
vi.mock('@/features/marketing/sites/services/rate-limit', () => ({ consumeSiteRate: vi.fn(async () => true) }))
vi.mock('@/features/conversations/services/conversation-assignment', () => ({ evaluateConversationOwner: vi.fn(async () => undefined) }))
vi.mock('@/features/conversations/services/campaign-reservation', () => ({ startCampaignReservation: vi.fn() }))
vi.mock('@/features/sales-agent/services/turn-service', () => ({ handleInboundForAgent: vi.fn() }))
vi.mock('@/features/sales-agent/services/session-service', () => ({ releaseReturnedConversation: vi.fn(async () => true) }))
vi.mock('@/features/campaigns/services/campaign-lead-owner', () => ({ assignCampaignLeadsOfReply: vi.fn(async () => 0) }))
vi.mock('@/features/campaigns/dispatch/reply-attribution', () => ({ recordCampaignReply: vi.fn(async () => undefined) }))
vi.mock('@/features/whatsapp/services/opt-out-service', () => ({ applyOptOut: vi.fn(), optOutOrigin: vi.fn(), priceContextFor: vi.fn() }))
vi.mock('@/features/whatsapp/numbers/credentials', () => ({ credentialsOf: () => null }))
vi.mock('@/features/whatsapp/meta/read-receipt', () => ({ markMessageRead: vi.fn() }))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: mocks.send }))

import { processInboundEvent } from '@/features/whatsapp/inbound/inbound-service'

const A = new Types.ObjectId()
const B = new Types.ObjectId()
const NUMBER_A = new Types.ObjectId()
const NUMBER_B = new Types.ObjectId()
// Reação sem mensagem-alvo: percorre o roteamento por empresa sem gravar mensagem.
const event = { wabaId: 'W1', phoneNumberId: 'P1', displayPhoneNumber: null, profileName: 'Ana', message: { id: 'wamid.1', from: '5541999999999', type: 'reaction', reaction: { emoji: '👍' } } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.optOut.mockReturnValue(null)
  mocks.pending = null
  mocks.stored = {}
  mocks.numbers = [
    { _id: NUMBER_A, companyId: A, phoneNumberId: 'P1', ativo: true, confirmacaoLeitura: 'nao_enviar' },
    { _id: NUMBER_B, companyId: B, phoneNumberId: 'P1', confirmacaoLeitura: 'nao_enviar' },
  ]
  mocks.companies = [{ _id: A }, { _id: B }]
  mocks.exists.mockResolvedValue(null)
  mocks.route.mockImplementation(async (input: { companyId: Types.ObjectId }) => ({ contact: { _id: new Types.ObjectId() }, conversation: { _id: new Types.ObjectId(), companyId: input.companyId }, roteamento: { motivo: 'numero_da_empresa', phoneNumberId: 'P1' }, novoContato: true }))
})

describe('processInboundEvent', () => {
  it('o mesmo número cadastrado em duas empresas entrega a mensagem às DUAS', async () => {
    expect(await processInboundEvent(event)).toEqual({ outcome: 'processada', companies: 2, failures: 0 })
    expect(mocks.route).toHaveBeenCalledTimes(2)
    // ZC-37: cada empresa roteia para a conversa do SEU cadastro do número.
    expect(mocks.route).toHaveBeenCalledWith(expect.objectContaining({ companyId: A, celular: '5541999999999', displayName: 'Ana', phoneNumberId: 'P1', whatsappNumberId: NUMBER_A }))
    expect(mocks.route).toHaveBeenCalledWith(expect.objectContaining({ companyId: B, whatsappNumberId: NUMBER_B }))
    expect(mocks.route.mock.calls.every(([input]) => !('filialEntradaId' in (input as object)))).toBe(true)
    expect(mocks.exists).toHaveBeenCalledWith({ companyId: A, canalMessageId: 'wamid.1' })
    expect(mocks.exists).toHaveBeenCalledWith({ companyId: B, canalMessageId: 'wamid.1' })
  })

  it('só empresas ativas recebem', async () => {
    mocks.companies = [{ _id: B }]
    expect(await processInboundEvent(event)).toEqual({ outcome: 'processada', companies: 1, failures: 0 })
    expect(mocks.companyFind).toHaveBeenCalledWith({ _id: { $in: [A, B] }, ativa: true })
    expect(mocks.route).toHaveBeenCalledTimes(1)
    mocks.companies = []
    expect(await processInboundEvent(event)).toEqual({ outcome: 'descartada', companies: 0, failures: 0 })
  })

  it('ZC-37: número desativado numa empresa é descartado nela; nas demais segue entregue', async () => {
    mocks.numbers = [{ ...mocks.numbers[0]!, ativo: false }, mocks.numbers[1]!]
    mocks.companies = [{ _id: B }]
    expect(await processInboundEvent(event)).toEqual({ outcome: 'processada', companies: 1, failures: 0 })
    expect(mocks.route).toHaveBeenCalledTimes(1)
    expect(mocks.companyFind).toHaveBeenCalledWith({ _id: { $in: [B] }, ativa: true })
    mocks.numbers = mocks.numbers.map((number) => ({ ...number, ativo: false }))
    expect(await processInboundEvent(event)).toEqual({ outcome: 'descartada', companies: 0, failures: 0 })
  })

  it('ZC-93: falha ao ler o Marketing não impede a entrega e não guarda a evidência', async () => {
    mocks.companies = [{ _id: B }]
    const { handleInboundForAgent } = await import('@/features/sales-agent/services/turn-service')
    vi.mocked(handleInboundForAgent).mockResolvedValueOnce('ignorada')
    mocks.collection.mockRejectedValueOnce(new Error('banco indisponível'))
    const text = { id: 'wamid.93', from: '5541999999999', type: 'text', text: { body: 'Oi' }, referral: { source_type: 'ad', source_id: '120', ctwa_clid: 'CLIQUE-SECRETO' } }
    expect(await processInboundEvent({ ...event, message: text })).toEqual({ outcome: 'processada', companies: 1, failures: 0 })
    const { Message } = await import('@/lib/db/models/Message')
    const saved = vi.mocked(Message.create).mock.calls[0]![0] as unknown as { marketing: { evidencia: unknown } }
    expect(saved.marketing.evidencia).toBeNull()
    expect(JSON.stringify(saved)).not.toContain('CLIQUE-SECRETO')
  })

  it('ZC-97: a referência do site sai do texto e fica na mensagem só pela impressão', async () => {
    vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', Buffer.alloc(32, 7).toString('base64'))
    mocks.companies = [{ _id: B }]
    mocks.collection.mockResolvedValueOnce(true)
    const { handleInboundForAgent } = await import('@/features/sales-agent/services/turn-service')
    vi.mocked(handleInboundForAgent).mockResolvedValueOnce('ignorada')
    const text = { id: 'wamid.97', from: '5541999999999', type: 'text', text: { body: 'Oi\n\nRef: ZT-A7K2M9PX4Q' } }
    expect(await processInboundEvent({ ...event, message: text })).toEqual({ outcome: 'processada', companies: 1, failures: 0 })
    vi.unstubAllEnvs()
    const { Message } = await import('@/lib/db/models/Message')
    const saved = vi.mocked(Message.create).mock.calls[0]![0] as unknown as { conteudo: { texto: string }; marketing: { referencia: { hash: string } } }
    expect(saved.conteudo.texto).toBe('Oi')
    expect(saved.marketing.referencia.hash).toEqual(expect.any(String))
    expect(JSON.stringify(saved)).not.toContain('A7K2M9PX4Q')
  })

  it('número não cadastrado em nenhuma empresa → descartada, sem roteamento', async () => {
    mocks.numbers = []
    expect(await processInboundEvent(event)).toEqual({ outcome: 'descartada', companies: 0, failures: 0 })
    expect(mocks.companyFind).not.toHaveBeenCalled()
    expect(mocks.route).not.toHaveBeenCalled()
  })

  it('falha na primeira empresa não impede a entrega à segunda (cada empresa isolada)', async () => {
    mocks.route.mockRejectedValueOnce(new Error('Mongo fora na empresa A'))
    expect(await processInboundEvent(event)).toEqual({ outcome: 'processada', companies: 2, failures: 1 })
    expect(mocks.route).toHaveBeenCalledTimes(2)
    expect(mocks.route).toHaveBeenLastCalledWith(expect.objectContaining({ companyId: B }))
  })

  it('falha em todas as empresas: lança para o webhook registrar o erro', async () => {
    mocks.route.mockRejectedValue(new Error('fora'))
    await expect(processInboundEvent(event)).rejects.toThrow(/não entregue a nenhuma das 2/)
  })

  it('ZC-45: a confirmação automática de descadastro sai pelo número da conversa com a origem "automatico"', async () => {
    mocks.numbers = [mocks.numbers[0]!]
    mocks.companies = [{ _id: A }]
    mocks.optOut.mockReturnValue('descadastro')
    mocks.send.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.R' })
    mocks.route.mockImplementation(async (input: { companyId: Types.ObjectId }) => ({ contact: { _id: new Types.ObjectId(), clientId: null }, conversation: { _id: new Types.ObjectId(), companyId: input.companyId, whatsappNumberId: NUMBER_A }, roteamento: { motivo: 'numero_da_empresa', phoneNumberId: 'P1' }, novoContato: false }))
    await processInboundEvent({ ...event, message: { id: 'wamid.2', from: '5541999999999', type: 'text', text: { body: 'SAIR' } } })
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ origem: 'automatico', whatsappNumberId: String(NUMBER_A), payload: { type: 'text', text: 'Pronto, você não recebe mais mensagens.' } }))
  })

  it('ZC-69: remetente automático ("ignorada") não roda a regra da carteira; "fora" roda; com responsável, o agente nem é chamado', async () => {
    const { handleInboundForAgent } = await import('@/features/sales-agent/services/turn-service')
    const { evaluateConversationOwner } = await import('@/features/conversations/services/conversation-assignment')
    mocks.numbers = [mocks.numbers[0]!]
    mocks.companies = [{ _id: A }]
    const unsupported = { ...event, message: { id: 'wamid.3', from: '5511927276717', type: 'interactive', interactive: { type: 'list' } } }
    vi.mocked(handleInboundForAgent).mockResolvedValueOnce('ignorada')
    await processInboundEvent(unsupported)
    expect(handleInboundForAgent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ tipo: 'unsupported' }))
    expect(evaluateConversationOwner).not.toHaveBeenCalled()
    vi.mocked(handleInboundForAgent).mockResolvedValueOnce('fora')
    await processInboundEvent({ ...unsupported, message: { ...unsupported.message, id: 'wamid.4' } })
    expect(evaluateConversationOwner).toHaveBeenCalledTimes(1)
    vi.clearAllMocks()
    mocks.exists.mockResolvedValue(null)
    mocks.route.mockImplementation(async (input: { companyId: Types.ObjectId }) => ({ contact: { _id: new Types.ObjectId() }, conversation: { _id: new Types.ObjectId(), companyId: input.companyId, responsavelId: new Types.ObjectId() }, roteamento: { motivo: 'numero_da_empresa', phoneNumberId: 'P1' }, novoContato: false }))
    await processInboundEvent({ ...unsupported, message: { ...unsupported.message, id: 'wamid.5' } })
    expect(handleInboundForAgent).not.toHaveBeenCalled()
  })

  it('ZC-90: descadastro numa conversa com o agente esperando o cliente (campanha) tira a marca ANTES da regra da carteira', async () => {
    const { releaseReturnedConversation } = await import('@/features/sales-agent/services/session-service')
    const { evaluateConversationOwner } = await import('@/features/conversations/services/conversation-assignment')
    const { handleInboundForAgent } = await import('@/features/sales-agent/services/turn-service')
    mocks.numbers = [mocks.numbers[0]!]
    mocks.companies = [{ _id: A }]
    mocks.optOut.mockReturnValue('descadastro')
    mocks.send.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.R' })
    const conversationId = new Types.ObjectId()
    mocks.route.mockImplementation(async (input: { companyId: Types.ObjectId }) => ({ contact: { _id: new Types.ObjectId(), clientId: null }, conversation: { _id: conversationId, companyId: input.companyId, whatsappNumberId: NUMBER_A, responsavelId: null, agente: { status: 'atendendo', sessionId: null } }, roteamento: { motivo: 'numero_da_empresa', phoneNumberId: 'P1' }, novoContato: false }))
    await processInboundEvent({ ...event, message: { id: 'wamid.6', from: '5541999999999', type: 'text', text: { body: 'SAIR' } } })
    expect(handleInboundForAgent).not.toHaveBeenCalled()
    expect(releaseReturnedConversation).toHaveBeenCalledWith(String(A), conversationId, 'opt_out')
    expect(evaluateConversationOwner).toHaveBeenCalledWith(conversationId, { origem: 'inbound' })
    expect(vi.mocked(releaseReturnedConversation).mock.invocationCallOrder[0]!).toBeLessThan(vi.mocked(evaluateConversationOwner).mock.invocationCallOrder[0]!)
  })

  it('ZC-90 F2: falha ao abrir o atendimento solta a espera do agente ANTES da regra da carteira; o lead da campanha vai a quem recebeu', async () => {
    const { releaseReturnedConversation } = await import('@/features/sales-agent/services/session-service')
    const { evaluateConversationOwner } = await import('@/features/conversations/services/conversation-assignment')
    const { handleInboundForAgent } = await import('@/features/sales-agent/services/turn-service')
    const { assignCampaignLeadsOfReply } = await import('@/features/campaigns/services/campaign-lead-owner')
    mocks.numbers = [mocks.numbers[0]!]
    mocks.companies = [{ _id: A }]
    const conversationId = new Types.ObjectId()
    mocks.route.mockImplementation(async (input: { companyId: Types.ObjectId }) => ({ contact: { _id: new Types.ObjectId(), clientId: null }, conversation: { _id: conversationId, companyId: input.companyId, responsavelId: null, agente: { status: 'atendendo', sessionId: null } }, roteamento: { motivo: 'numero_da_empresa', phoneNumberId: 'P1' }, novoContato: false }))
    vi.mocked(handleInboundForAgent).mockRejectedValueOnce(new Error('IA fora'))
    await processInboundEvent({ ...event, message: { id: 'wamid.8', from: '5541999999999', type: 'text', text: { body: 'Quero saber mais' } } })
    expect(releaseReturnedConversation).toHaveBeenCalledWith(String(A), conversationId, 'falha')
    expect(vi.mocked(releaseReturnedConversation).mock.invocationCallOrder[0]!).toBeLessThan(vi.mocked(evaluateConversationOwner).mock.invocationCallOrder[0]!)
    expect(assignCampaignLeadsOfReply).toHaveBeenCalledWith(String(A), conversationId, expect.anything())
  })

  it('ZC-90 F2: a espera não sai (escrita falha 3 vezes): sem regra da carteira, mensagem pendente; a reentrega retoma e entrega', async () => {
    const { releaseReturnedConversation } = await import('@/features/sales-agent/services/session-service')
    const { evaluateConversationOwner } = await import('@/features/conversations/services/conversation-assignment')
    const { handleInboundForAgent } = await import('@/features/sales-agent/services/turn-service')
    const { Message } = await import('@/lib/db/models/Message')
    mocks.numbers = [mocks.numbers[0]!]
    mocks.companies = [{ _id: A }]
    const conversationId = new Types.ObjectId()
    const conversation = { _id: conversationId, companyId: A, responsavelId: null, clientId: null, agente: { status: 'atendendo', sessionId: null } }
    mocks.route.mockImplementation(async () => ({ contact: { _id: new Types.ObjectId(), clientId: null }, conversation, roteamento: { motivo: 'numero_da_empresa', phoneNumberId: 'P1' }, novoContato: false }))
    vi.mocked(handleInboundForAgent).mockRejectedValue(new Error('IA fora'))
    vi.mocked(releaseReturnedConversation).mockRejectedValue(new Error('escrita recusada'))
    const text = { ...event, message: { id: 'wamid.10', from: '5541999999999', type: 'text', text: { body: 'Quero saber mais' } } }
    await processInboundEvent(text)
    expect(releaseReturnedConversation).toHaveBeenCalledTimes(3)
    expect(evaluateConversationOwner).not.toHaveBeenCalled()
    expect(vi.mocked(Message.create).mock.calls[0]![0]).toMatchObject({ encaminhamento: 'descadastro', encaminhamentoReserva: { token: expect.any(String) } })
    // Descadastro e atribuição concluídos (etapas avançam com a reserva), mas o encaminhamento não terminou: a reserva sai.
    expect(Message.updateOne).toHaveBeenCalledWith(expect.objectContaining({ encaminhamento: 'descadastro' }), { $set: { encaminhamento: 'atribuir_campanha' } })
    expect(Message.updateOne).toHaveBeenCalledWith(expect.objectContaining({ encaminhamento: 'atribuir_campanha' }), { $set: { encaminhamento: 'encaminhar' } })
    expect(Message.updateOne).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ encaminhamento: 'feito' }) }))
    expect(Message.updateOne).toHaveBeenCalledWith(expect.anything(), { $set: { encaminhamentoReserva: null } })

    // Reentrega: a mensagem já existe e está pendente — o encaminhamento é retomado, sem gravar outra mensagem.
    vi.clearAllMocks()
    vi.mocked(handleInboundForAgent).mockRejectedValue(new Error('IA fora'))
    vi.mocked(releaseReturnedConversation).mockResolvedValue(true)
    mocks.exists.mockResolvedValue({ _id: 'm1' })
    mocks.pending = { _id: 'm1', companyId: A, conversationId, tipo: 'text', conteudo: { texto: 'Quero saber mais' }, encaminhamento: 'encaminhar' }
    mocks.stored = conversation
    expect(await processInboundEvent(text)).toEqual({ outcome: 'processada', companies: 1, failures: 0 })
    expect(Message.create).not.toHaveBeenCalled()
    expect(releaseReturnedConversation).toHaveBeenCalledWith(String(A), conversationId, 'falha')
    expect(evaluateConversationOwner).toHaveBeenCalledWith(conversationId, { origem: 'inbound' })
    expect(Message.findOneAndUpdate).toHaveBeenCalledWith(expect.objectContaining({ _id: 'm1', encaminhamento: { $in: ['descadastro', 'atribuir_campanha', 'encaminhar'] } }), expect.anything(), expect.anything())
    expect(Message.updateOne).toHaveBeenCalledWith(expect.objectContaining({ _id: 'm1', companyId: A, encaminhamento: 'encaminhar', 'encaminhamentoReserva.token': expect.any(String) }), { $set: { encaminhamento: 'feito', encaminhamentoReserva: null } })
    vi.mocked(handleInboundForAgent).mockReset()
    vi.mocked(releaseReturnedConversation).mockReset()
  })

  it('ZC-90: agente que assumiu a resposta não solta a espera nem roda a carteira', async () => {
    const { releaseReturnedConversation } = await import('@/features/sales-agent/services/session-service')
    const { evaluateConversationOwner } = await import('@/features/conversations/services/conversation-assignment')
    const { handleInboundForAgent } = await import('@/features/sales-agent/services/turn-service')
    mocks.numbers = [mocks.numbers[0]!]
    mocks.companies = [{ _id: A }]
    mocks.route.mockImplementation(async (input: { companyId: Types.ObjectId }) => ({ contact: { _id: new Types.ObjectId(), clientId: null }, conversation: { _id: new Types.ObjectId(), companyId: input.companyId, responsavelId: null, agente: { status: 'atendendo', sessionId: null } }, roteamento: { motivo: 'numero_da_empresa', phoneNumberId: 'P1' }, novoContato: false }))
    vi.mocked(handleInboundForAgent).mockResolvedValueOnce('agente')
    await processInboundEvent({ ...event, message: { id: 'wamid.9', from: '5541999999999', type: 'text', text: { body: 'Oi' } } })
    expect(releaseReturnedConversation).not.toHaveBeenCalled()
    expect(evaluateConversationOwner).not.toHaveBeenCalled()
  })

  it('ZC-90 F18: a chegada no webhook vira o recebimento da mensagem e o da última entrada da conversa', async () => {
    const { Message } = await import('@/lib/db/models/Message')
    const { Conversation } = await import('@/lib/db/models/Conversation')
    mocks.numbers = [mocks.numbers[0]!]
    mocks.companies = [{ _id: A }]
    mocks.route.mockImplementation(async (input: { companyId: Types.ObjectId }) => ({ contact: { _id: new Types.ObjectId(), clientId: null }, conversation: { _id: new Types.ObjectId(), companyId: input.companyId, responsavelId: 'u1' }, roteamento: { motivo: 'numero_da_empresa', phoneNumberId: 'P1' }, novoContato: false }))
    const arrivedAt = new Date('2026-12-17T10:00:00.300Z')
    await processInboundEvent({ ...event, message: { id: 'wamid.11', from: '5541999999999', type: 'text', text: { body: 'Oi' } } }, arrivedAt)
    expect(vi.mocked(Message.create).mock.calls[0]![0]).toMatchObject({ recebidaEm: arrivedAt })
    expect(Conversation.updateOne).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({ ultimaEntradaEm: arrivedAt }) })
  })

  it('ZC-90: descadastro sem a marca do agente não mexe no agente', async () => {
    const { releaseReturnedConversation } = await import('@/features/sales-agent/services/session-service')
    mocks.numbers = [mocks.numbers[0]!]
    mocks.companies = [{ _id: A }]
    mocks.optOut.mockReturnValue('descadastro')
    mocks.send.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.R' })
    mocks.route.mockImplementation(async (input: { companyId: Types.ObjectId }) => ({ contact: { _id: new Types.ObjectId(), clientId: null }, conversation: { _id: new Types.ObjectId(), companyId: input.companyId, whatsappNumberId: NUMBER_A }, roteamento: { motivo: 'numero_da_empresa', phoneNumberId: 'P1' }, novoContato: false }))
    await processInboundEvent({ ...event, message: { id: 'wamid.7', from: '5541999999999', type: 'text', text: { body: 'SAIR' } } })
    expect(releaseReturnedConversation).not.toHaveBeenCalled()
  })

  it('mensagem já recebida nas duas empresas → duplicada', async () => {
    mocks.exists.mockResolvedValue({ _id: 'm' })
    expect(await processInboundEvent(event)).toEqual({ outcome: 'duplicada', companies: 2, failures: 0 })
    expect(mocks.route).not.toHaveBeenCalled()
  })
})
