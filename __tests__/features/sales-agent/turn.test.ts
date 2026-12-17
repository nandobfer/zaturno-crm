import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica; estes testes não exercitam a configuração.
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())
import { planLimitsMock } from '../../helpers/plan-limits'

const mocks = vi.hoisted(() => ({
  sessions: [] as Array<Record<string, unknown> | null>,
  conversation: { _id: 'conv1', companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', contactId: 'ct1', clientId: 'cl1', responsavelId: null } as Record<string, unknown>,
  updateSession: vi.fn(),
  send: vi.fn(),
  handoff: vi.fn(),
  decide: vi.fn(),
  release: vi.fn(),
  sessionExists: vi.fn(async (): Promise<unknown> => null),
  /** Leituras sucessivas das mensagens pendentes (a última se repete). */
  messages: [] as Array<Array<Record<string, unknown>>>,
}))

const TEXT_MESSAGE = { _id: 'm1', tipo: 'text', conteudo: { texto: 'Preciso de pneu' }, direcao: 'entrada' }
const audio = (transcricao: Record<string, unknown> | undefined) => ({ _id: 'a1', tipo: 'media', direcao: 'entrada', conteudo: { midia: { mediaType: 'audio', voz: true, status: 'disponivel', storageKey: 'k', ...(transcricao ? { transcricao } : {}) } } })

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}
const SESSION = { _id: 's1', status: 'ativo', segmento: 'recorrente', grupo: 'jogadas', apresentado: true, qualificacao: [], considerados: [], escolhidos: [], jogadas: [], ofertaExtraFeita: false, contadores: { foraEscopo: 0, naoEntendeu: 0, semAvanco: 0, midiaNaoSuportada: 0, mensagensCliente: 0, mensagensAgente: 0 }, turno: { token: 't1' } }

vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/lib/db/models/AgentSession', () => ({
  AgentSession: { findOne: () => chain(() => mocks.sessions.shift() ?? null), findById: () => chain(() => SESSION), updateOne: mocks.updateSession, exists: mocks.sessionExists },
}))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { findById: () => chain(() => mocks.conversation) } }))
vi.mock('@/lib/db/models/Message', () => ({ Message: { findOne: () => chain(() => null), find: () => chain(() => (mocks.messages.length > 1 ? mocks.messages.shift()! : (mocks.messages[0] ?? [TEXT_MESSAGE]))) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: () => chain(() => null) } }))
vi.mock('@/features/ai/server/settings', () => ({ loadAiFeature: vi.fn(async () => ({ settings: { provider: 'gemini', model: 'm', variant: null, temperature: null, maxOutputTokens: null, timeoutSeconds: 30, groupingSeconds: 8 } })) }))
vi.mock('@/features/sales-agent/services/settings-service', () => ({ loadSalesAgentSettings: vi.fn(async () => ({ ativo: true, config: { assuntos: { robo: { ignorar: false, confirmarIa: false } }, geral: { nome: 'Ana' } } })), salesAgentAiAvailability: vi.fn() }))
vi.mock('@/features/sales-agent/services/context-service', () => ({
  buildAgentContext: vi.fn(async () => ({
    context: { empresa: { nome: 'Acme' }, config: { geral: { nome: 'Ana', apresentarComoAssistente: true, saudacao: '' }, assuntos: { insatisfeito: true, semAvanco: { ativo: false, mensagens: 10 } }, oportunidades: { jogadas: { volume: true }, limiteVolume: 20 } }, maxMessageLength: 700, contato: { primeiroNome: 'João', nome: 'João' }, perfil: { grupo: 'jogadas', indisponivel: false, frota: [] } },
    catalog: { search: async () => ({ produtos: [], relaxado: false }), byIds: async () => [] },
  })),
  openLeadFor: vi.fn(),
}))
vi.mock('@/features/sales-agent/services/contact-memory-service', () => ({ contactMemoryPort: () => ({}) }))
vi.mock('@/features/sales-agent/services/agent-messages', () => ({ sendAgentMessages: mocks.send }))
vi.mock('@/features/sales-agent/services/handoff-service', () => ({ handoffToSeller: mocks.handoff }))
vi.mock('@/features/sales-agent/services/session-service', () => ({ endSession: vi.fn(), findActiveSession: vi.fn(), openSession: vi.fn(), releaseReturnedConversation: mocks.release }))
vi.mock('@/features/conversations/services/message-media-service', () => ({ downloadInboundMedia: vi.fn() }))
vi.mock('@/features/conversations/services/contact-opt-out', () => ({ isOptedOut: vi.fn(async () => false) }))

import { campaignOfMessage, handleInboundForAgent, runScheduledTurn, setAgentBrainFactory, setAgentSleep } from '@/features/sales-agent/services/turn-service'
import { loadSalesAgentSettings, salesAgentAiAvailability } from '@/features/sales-agent/services/settings-service'
import { openLeadFor } from '@/features/sales-agent/services/context-service'
import { findActiveSession, openSession } from '@/features/sales-agent/services/session-service'
import { consumeQuota, PlanLimitError } from '@/features/company-plan/services/plan-limits'

const decision = (patch: Record<string, unknown> = {}) => ({ ok: true, decision: { mensagens: ['Qual a medida?'], qualificacao: [], produtosConsiderados: [], escolhidos: [], jogadas: [], passagem: null, entendeu: true, foraDoEscopo: false, insatisfeito: false, novaInformacaoObrigatoria: true, midiaIlegivel: null, ...patch } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.conversation.responsavelId = null
  setAgentSleep(async () => {})
  setAgentBrainFactory(() => ({ decide: mocks.decide }))
  mocks.decide.mockResolvedValue(decision())
  mocks.messages = []
})

describe('campanha do atendimento', () => {
  it('vem da mensagem que abriu o atendimento (resposta à campanha); sem ela, nenhuma', async () => {
    expect(await campaignOfMessage('aaaaaaaaaaaaaaaaaaaaaaaa', { _id: 'm1', campanhaId: 'cmp1' } as never)).toBe('cmp1')
    expect(await campaignOfMessage('aaaaaaaaaaaaaaaaaaaaaaaa', { _id: 'm1', campanhaId: null } as never)).toBeNull()
  })
})

describe('conversa devolvida ao agente', () => {
  const RETURNED = { status: 'atendendo', sessionId: null, motivo: null, desde: new Date() }

  beforeEach(() => {
    vi.mocked(salesAgentAiAvailability).mockResolvedValue({ available: true } as never)
    vi.mocked(findActiveSession).mockResolvedValue(null)
    mocks.conversation.agente = RETURNED
  })

  afterEach(() => {
    delete mocks.conversation.agente
  })

  it('o lead mudou de etapa antes de o cliente escrever: a marca sai e a regra da carteira roda', async () => {
    vi.mocked(openLeadFor).mockResolvedValue({ _id: 'lead1', etapa: 'venda_quente' } as never)
    expect(await handleInboundForAgent(mocks.conversation as never, TEXT_MESSAGE as never)).toBe('fora')
    expect(mocks.release).toHaveBeenCalledWith('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1', 'etapa')
    expect(openSession).not.toHaveBeenCalled()
  })

  it('o cliente escreve: o atendimento abre e o agente responde', async () => {
    vi.mocked(openLeadFor).mockResolvedValue({ _id: 'lead1', etapa: 'lead' } as never)
    vi.mocked(loadSalesAgentSettings).mockResolvedValueOnce({ ativo: true, config: { assuntos: { robo: { ignorar: false, confirmarIa: false } }, geral: { nome: 'Ana' }, oportunidades: { grupoControle: 0 } } } as never)
    vi.mocked(openSession).mockResolvedValue({ _id: 's1', turno: {} } as never)
    expect(await handleInboundForAgent(mocks.conversation as never, TEXT_MESSAGE as never)).toBe('agente')
    expect(openSession).toHaveBeenCalled()
    expect(mocks.release).not.toHaveBeenCalled()
    expect(consumeQuota).toHaveBeenCalledWith('aaaaaaaaaaaaaaaaaaaaaaaa', [
      { feature: 'agente_conversas_mes', n: 1 },
      { feature: 'agente_conversas_dia', n: 1 },
    ])
  })

  it('ZC-90: a mensagem já abriu um atendimento (outro executor): não consome a cota nem abre outro', async () => {
    vi.mocked(openLeadFor).mockResolvedValue({ _id: 'lead1', etapa: 'lead' } as never)
    mocks.sessionExists.mockResolvedValueOnce({ _id: 's-outro' })
    expect(await handleInboundForAgent(mocks.conversation as never, TEXT_MESSAGE as never)).toBe('agente')
    expect(mocks.sessionExists).toHaveBeenCalledWith({ companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', aberturaMensagemId: 'm1' })
    expect(consumeQuota).not.toHaveBeenCalled()
    expect(openSession).not.toHaveBeenCalled()
  })

  it('ZC-90: outro executor abriu o atendimento desta mensagem no meio do caminho (índice único): a cota volta', async () => {
    const { releaseQuota } = await import('@/features/company-plan/services/plan-limits')
    vi.mocked(openLeadFor).mockResolvedValue({ _id: 'lead1', etapa: 'lead' } as never)
    vi.mocked(loadSalesAgentSettings).mockResolvedValueOnce({ ativo: true, config: { assuntos: { robo: { ignorar: false, confirmarIa: false } }, geral: { nome: 'Ana' }, oportunidades: { grupoControle: 0 } } } as never)
    vi.mocked(openSession).mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }))
    expect(await handleInboundForAgent(mocks.conversation as never, TEXT_MESSAGE as never)).toBe('agente')
    expect(openSession).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ aberturaMensagemId: 'm1' }))
    expect(releaseQuota).toHaveBeenCalledTimes(1)
  })

  it('limite de conversas do plano (ZC-12, dia ou mês): o agente não abre atendimento novo, a marca sai e a conversa segue no Atendimento', async () => {
    vi.mocked(openLeadFor).mockResolvedValue({ _id: 'lead1', etapa: 'lead' } as never)
    vi.mocked(loadSalesAgentSettings).mockResolvedValueOnce({ ativo: true, config: { assuntos: { robo: { ignorar: false, confirmarIa: false } }, geral: { nome: 'Ana' }, oportunidades: { grupoControle: 0 } } } as never)
    vi.mocked(consumeQuota).mockRejectedValueOnce(new PlanLimitError({ feature: 'agente_conversas_dia', plano: 'Lua', limite: 1, necessario: 1, saldo: 0 }, false))
    expect(await handleInboundForAgent(mocks.conversation as never, TEXT_MESSAGE as never)).toBe('fora')
    expect(openSession).not.toHaveBeenCalled()
    expect(mocks.release).toHaveBeenCalledWith('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1', 'limite_plano')
  })

  it('atendimento já aberto (retomada dentro das 24 h) não consome o limite', async () => {
    vi.mocked(openLeadFor).mockResolvedValue({ _id: 'lead1', etapa: 'lead' } as never)
    vi.mocked(loadSalesAgentSettings).mockResolvedValueOnce({ ativo: true, config: { assuntos: { robo: { ignorar: false, confirmarIa: false } }, geral: { nome: 'Ana' }, oportunidades: { grupoControle: 0 } } } as never)
    vi.mocked(findActiveSession).mockResolvedValue({ _id: 's1', turno: {}, ultimaMensagemEm: new Date() } as never)
    expect(await handleInboundForAgent(mocks.conversation as never, { ...TEXT_MESSAGE, enviadaEm: new Date() } as never)).toBe('agente')
    expect(consumeQuota).not.toHaveBeenCalled()
  })

  it('ZC-90 F4: resposta à campanha num atendimento já aberto sem campanha vincula a campanha à sessão', async () => {
    vi.mocked(openLeadFor).mockResolvedValue({ _id: 'lead1', etapa: 'lead' } as never)
    vi.mocked(findActiveSession).mockResolvedValue({ _id: 's1', turno: {}, ultimaMensagemEm: new Date(), campanhaId: null } as never)
    expect(await handleInboundForAgent(mocks.conversation as never, { ...TEXT_MESSAGE, enviadaEm: new Date(), campanhaId: 'cmp1' } as never)).toBe('agente')
    expect(mocks.updateSession).toHaveBeenCalledWith({ _id: 's1', campanhaId: null }, { $set: { campanhaId: 'cmp1' } })
  })

  it('ZC-90 F4: atendimento que já tem outra campanha fica com a dele; mensagem sem campanha não grava nada', async () => {
    vi.mocked(openLeadFor).mockResolvedValue({ _id: 'lead1', etapa: 'lead' } as never)
    vi.mocked(findActiveSession).mockResolvedValue({ _id: 's1', turno: {}, ultimaMensagemEm: new Date(), campanhaId: 'outra' } as never)
    await handleInboundForAgent(mocks.conversation as never, { ...TEXT_MESSAGE, enviadaEm: new Date(), campanhaId: 'cmp1' } as never)
    vi.mocked(findActiveSession).mockResolvedValue({ _id: 's1', turno: {}, ultimaMensagemEm: new Date(), campanhaId: null } as never)
    await handleInboundForAgent(mocks.conversation as never, { ...TEXT_MESSAGE, enviadaEm: new Date(), campanhaId: null } as never)
    expect(mocks.updateSession.mock.calls.some(([filter]) => 'campanhaId' in (filter as object))).toBe(false)
  })
})

describe('turno do agente (atendimento real)', () => {
  it('responde quando o token ainda é o atual', async () => {
    mocks.sessions = [SESSION, SESSION]
    expect(await runScheduledTurn('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1' as never, 's1' as never, 't1')).toBe('respondido')
    expect(mocks.send).toHaveBeenCalledWith(mocks.conversation, expect.objectContaining({ textos: ['Qual a medida?'], agenteNome: 'Ana' }))
  })

  it('o cérebro do turno recebe a lista de provedores de reserva salva no uso', async () => {
    const { loadAiFeature } = await import('@/features/ai/server/settings')
    const reserva = { provider: 'anthropic', model: 'claude-sonnet', variant: null }
    vi.mocked(loadAiFeature).mockResolvedValueOnce({ settings: { provider: 'gemini', model: 'm', variant: null, temperature: null, maxOutputTokens: null, timeoutSeconds: 30, groupingSeconds: 8, fallbacks: [reserva] } } as never)
    const factory = vi.fn(() => ({ decide: mocks.decide }))
    setAgentBrainFactory(factory)
    mocks.sessions = [SESSION, SESSION]
    expect(await runScheduledTurn('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1' as never, 's1' as never, 't1')).toBe('respondido')
    expect(factory).toHaveBeenCalledWith(expect.objectContaining({ provider: 'gemini', fallbacks: [reserva], companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa' }))
  })

  it('mensagem nova trocou o token: este turno desiste (uma resposta só)', async () => {
    mocks.sessions = [null]
    expect(await runScheduledTurn('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1' as never, 's1' as never, 't-antigo')).toBe('descartado')
    expect(mocks.decide).not.toHaveBeenCalled()
  })

  it('conversa assumida enquanto o agente preparava: a resposta é descartada', async () => {
    mocks.sessions = [SESSION, SESSION]
    mocks.decide.mockImplementation(async () => {
      mocks.conversation.responsavelId = 'u1'
      return decision()
    })
    expect(await runScheduledTurn('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1' as never, 's1' as never, 't1')).toBe('descartado')
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.updateSession).not.toHaveBeenCalled()
  })

  it('gatilho de passagem chama a passagem com o motivo', async () => {
    mocks.sessions = [SESSION, SESSION]
    mocks.decide.mockResolvedValue(decision({ mensagens: [], passagem: { motivo: 'pedido_cotacao', assunto: null } }))
    expect(await runScheduledTurn('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1' as never, 's1' as never, 't1')).toBe('passado')
    expect(mocks.handoff).toHaveBeenCalledWith(expect.objectContaining({ motivo: 'pedido_cotacao', agentName: 'Ana' }))
  })
})

describe('áudio transcrito', () => {
  it('com o Gemini (ouve áudio), o agente recebe a transcrição em texto, sem o arquivo', async () => {
    mocks.sessions = [SESSION, SESSION]
    mocks.messages = [[audio({ status: 'pronta', texto: 'Quero dois pneus aro 22', tentativas: 1, origem: 'automatica' })]]
    expect(await runScheduledTurn('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1' as never, 's1' as never, 't1')).toBe('respondido')
    const request = mocks.decide.mock.calls[0]![0] as { incoming: Array<Record<string, unknown>> }
    expect(request.incoming).toEqual([{ tipo: 'audio', texto: 'Quero dois pneus aro 22', arquivo: null, transcricao: 'pronta' }])
  })

  it('espera a transcrição em andamento terminar antes de responder', async () => {
    mocks.sessions = [SESSION, SESSION, SESSION]
    mocks.messages = [[audio({ status: 'processando', tentativas: 0, origem: 'automatica' })], [audio({ status: 'pronta', texto: 'Tem pneu?', tentativas: 1, origem: 'automatica' })]]
    expect(await runScheduledTurn('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1' as never, 's1' as never, 't1')).toBe('respondido')
    const request = mocks.decide.mock.calls[0]![0] as { incoming: Array<Record<string, unknown>> }
    expect(request.incoming[0]).toMatchObject({ texto: 'Tem pneu?', transcricao: 'pronta' })
  })

  it('transcrição que falhou (já com a nova tentativa): responde "Não consegui entender o áudio" sem chamar o modelo', async () => {
    mocks.sessions = [SESSION, SESSION]
    mocks.messages = [[audio({ status: 'falha', tentativas: 2, origem: 'automatica' })]]
    expect(await runScheduledTurn('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1' as never, 's1' as never, 't1')).toBe('respondido')
    expect(mocks.decide).not.toHaveBeenCalled()
    expect(mocks.send).toHaveBeenCalledWith(mocks.conversation, expect.objectContaining({ textos: ['Não consegui entender o áudio. Pode me escrever?'] }))
  })

  it('nova mensagem durante a espera da transcrição: este turno desiste', async () => {
    mocks.sessions = [SESSION, null]
    mocks.messages = [[audio({ status: 'pendente', tentativas: 0, origem: 'automatica' })]]
    expect(await runScheduledTurn('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1' as never, 's1' as never, 't1')).toBe('descartado')
    expect(mocks.decide).not.toHaveBeenCalled()
  })
})
