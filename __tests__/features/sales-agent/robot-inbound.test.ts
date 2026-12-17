import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil: o de fábrica (Prospecção e Lead são colunas do agente).
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())
import { planLimitsMock } from '../../helpers/plan-limits'

/**
 * ZC-69: o Agente Atendente não responde a robô determinístico. A checagem roda ao receber, ANTES de abrir o atendimento
 * (D1, dono em 27/11/2026): mensagem ignorada não abre atendimento, não consome o plano nem roda a regra da carteira.
 */

const mocks = vi.hoisted(() => ({
  conversation: { _id: 'conv1', companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', contactId: 'ct1', clientId: null, responsavelId: null, filialId: 'bbbbbbbbbbbbbbbbbbbbbbbb' } as Record<string, unknown>,
  robo: { ignorar: true, confirmarIa: true },
  /** Mensagens anteriores da conversa (mais novas primeiro), lidas pela checagem. */
  history: [] as Array<Record<string, unknown>>,
  finds: [] as Array<Record<string, unknown>>,
  messageUpdates: [] as Array<Record<string, unknown>>,
  event: vi.fn(),
  check: vi.fn(),
  decide: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/lib/db/models/AgentSession', () => ({ AgentSession: { findOne: () => chain(() => null), updateOne: vi.fn(), exists: vi.fn(async () => null) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { findById: () => chain(() => mocks.conversation) } }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    findOne: () => chain(() => null),
    find: (filter: Record<string, unknown>) => {
      mocks.finds.push(filter)
      return chain(() => mocks.history)
    },
    updateOne: vi.fn(async (_filter: unknown, update: Record<string, unknown>) => mocks.messageUpdates.push(update)),
  },
}))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: () => chain(() => null) } }))
vi.mock('@/features/ai/server/settings', () => ({ loadAiFeature: vi.fn(async () => ({ settings: { provider: 'gemini', model: 'm', groupingSeconds: 8, timeoutSeconds: 30 } })) }))
vi.mock('@/features/sales-agent/services/settings-service', () => ({
  loadSalesAgentSettings: vi.fn(async () => ({ ativo: true, config: { geral: { nome: 'Luna' }, assuntos: { robo: mocks.robo }, oportunidades: { grupoControle: 0 } } })),
  salesAgentAiAvailability: vi.fn(async () => ({ available: true })),
}))
vi.mock('@/features/sales-agent/services/context-service', () => ({ buildAgentContext: vi.fn(), openLeadFor: vi.fn(async () => ({ _id: 'lead1', etapa: 'prospeccao' })) }))
vi.mock('@/features/sales-agent/services/contact-memory-service', () => ({ contactMemoryPort: () => ({}) }))
vi.mock('@/features/sales-agent/services/agent-messages', () => ({ sendAgentMessages: vi.fn() }))
vi.mock('@/features/sales-agent/services/handoff-service', () => ({ handoffToSeller: vi.fn() }))
vi.mock('@/features/sales-agent/services/session-service', () => ({ endSession: vi.fn(), findActiveSession: vi.fn(async () => null), openSession: vi.fn(async () => ({ _id: 's1', turno: {} })), releaseReturnedConversation: vi.fn() }))
vi.mock('@/features/conversations/services/message-media-service', () => ({ downloadInboundMedia: vi.fn() }))
vi.mock('@/features/conversations/services/contact-opt-out', () => ({ isOptedOut: vi.fn(async () => false) }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ recordConversationEvent: mocks.event }))

import { handleInboundForAgent, runScheduledTurn, setAgentBrainFactory, setAgentSleep, setRobotCheckPortFactory } from '@/features/sales-agent/services/turn-service'
import { openSession } from '@/features/sales-agent/services/session-service'
import { openLeadFor } from '@/features/sales-agent/services/context-service'
import { consumeQuota } from '@/features/company-plan/services/plan-limits'
import { runAfterResponse } from '@/lib/after-response'

const at = new Date('2026-11-27T14:24:14-03:00')
/** Caso real (Zaturno, +5511927276717, 27/11/2026): lista interativa de outro robô, gravada como "não suportado". */
const UNSUPPORTED = { _id: 'm1', tipo: 'unsupported', direcao: 'entrada', autor: 'cliente', conteudo: { tipoOriginal: 'interactive.list' }, enviadaEm: at }
const text = (texto: string, id = 'm2') => ({ _id: id, tipo: 'text', direcao: 'entrada', autor: 'cliente', conteudo: { texto }, enviadaEm: at })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.robo = { ignorar: true, confirmarIa: true }
  mocks.history = []
  mocks.finds = []
  mocks.messageUpdates = []
  mocks.check.mockResolvedValue({ ok: true, resposta: 'nao', valor: 0.1, modelo: 'jev-1' })
  setRobotCheckPortFactory(() => ({ fonte: 'jev', check: mocks.check }))
  setAgentSleep(async () => {})
  setAgentBrainFactory(() => ({ decide: mocks.decide }))
})

afterEach(() => vi.restoreAllMocks())

describe('mensagens de robô no atendimento real (ZC-69)', () => {
  it('caso real: botão/lista de outro robô não abre atendimento, não consome o plano e deixa a marca na conversa', async () => {
    expect(await handleInboundForAgent(mocks.conversation as never, UNSUPPORTED as never)).toBe('ignorada')
    expect(openSession).not.toHaveBeenCalled()
    expect(consumeQuota).not.toHaveBeenCalled()
    expect(runAfterResponse).not.toHaveBeenCalled()
    expect(mocks.check).not.toHaveBeenCalled()
    expect(mocks.event).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'agente_robo', dados: expect.objectContaining({ motivo: 'nao_suportada', messageId: 'm1', filialId: 'bbbbbbbbbbbbbbbbbbbbbbbb', leadId: 'lead1' }) }))
    expect(mocks.messageUpdates.at(-1)).toMatchObject({ $set: { agenteRobo: { status: 'ignorada', motivo: 'nao_suportada' } } })
  })

  it('o bloqueio é por mensagem: depois do robô, a pessoa que escreve é atendida', async () => {
    mocks.history = [UNSUPPORTED]
    expect(await handleInboundForAgent(mocks.conversation as never, text('Oi, quero saber de pneus') as never)).toBe('agente')
    expect(openSession).toHaveBeenCalled()
    expect(consumeQuota).toHaveBeenCalled()
  })

  it('menu automático e repetição idêntica também bloqueiam', async () => {
    expect(await handleInboundForAgent(mocks.conversation as never, text('Digite 1 para Vendas, 2 para Suporte') as never)).toBe('ignorada')
    mocks.history = [text('Bom dia! Obrigado pelo contato, já retornamos', 'm0'), { _id: 'out', direcao: 'saida', autor: 'agente', tipo: 'text', conteudo: { texto: 'Olá!' } }]
    expect(await handleInboundForAgent(mocks.conversation as never, text('Bom dia! Obrigado pelo contato, já retornamos') as never)).toBe('ignorada')
    expect(mocks.event).toHaveBeenLastCalledWith(expect.objectContaining({ dados: expect.objectContaining({ motivo: 'repetida' }) }))
  })

  it('texto normal segue o fluxo de hoje, com a resposta da IA registrada na mensagem', async () => {
    expect(await handleInboundForAgent(mocks.conversation as never, text('Olá! Sou a assistente virtual da Transportes X. Qual a medida?') as never)).toBe('agente')
    expect(mocks.messageUpdates[0]).toMatchObject({ $set: { agenteRobo: { status: 'avaliando' } } })
    expect(mocks.messageUpdates.at(-1)).toMatchObject({ $set: { agenteRobo: { status: 'liberada', ia: { resposta: 'nao' } } } })
  })

  it('IA "robô": não abre nem consome (o modelo do agente nem roda)', async () => {
    mocks.check.mockResolvedValue({ ok: true, resposta: 'sim', valor: 0.95, modelo: 'jev-1' })
    expect(await handleInboundForAgent(mocks.conversation as never, text('Olá, como posso ajudar?') as never)).toBe('ignorada')
    expect(openSession).not.toHaveBeenCalled()
    expect(consumeQuota).not.toHaveBeenCalled()
    expect(mocks.decide).not.toHaveBeenCalled()
    expect(mocks.event).toHaveBeenCalledWith(expect.objectContaining({ dados: expect.objectContaining({ motivo: 'ia' }) }))
  })

  it.each([
    ['incerto', { ok: true, resposta: 'incerto', valor: 0.5, modelo: 'jev-1' }],
    ['indisponível', { ok: false, error: 'JEV fora do ar' }],
  ])('IA %s: o agente atende como hoje', async (_label, result) => {
    mocks.check.mockResolvedValue(result)
    expect(await handleInboundForAgent(mocks.conversation as never, text('Olá, como posso ajudar?') as never)).toBe('agente')
    expect(openSession).toHaveBeenCalled()
  })

  it('"Confirmar com a IA" desligada: só os sinais do CRM, sem consultar a IA', async () => {
    mocks.robo = { ignorar: true, confirmarIa: false }
    expect(await handleInboundForAgent(mocks.conversation as never, text('Olá, como posso ajudar?') as never)).toBe('agente')
    expect(mocks.check).not.toHaveBeenCalled()
  })

  it('opção desligada: exatamente como hoje — o caso real abre atendimento', async () => {
    mocks.robo = { ignorar: false, confirmarIa: true }
    expect(await handleInboundForAgent(mocks.conversation as never, UNSUPPORTED as never)).toBe('agente')
    expect(openSession).toHaveBeenCalled()
    expect(mocks.event).not.toHaveBeenCalled()
    expect(mocks.finds).toHaveLength(0)
  })

  it('conversa que o agente não atenderia (etapa fora) não passa pela checagem', async () => {
    vi.mocked(openLeadFor).mockResolvedValueOnce({ _id: 'lead1', etapa: 'venda_quente' } as never)
    expect(await handleInboundForAgent(mocks.conversation as never, UNSUPPORTED as never)).toBe('fora')
    expect(mocks.event).not.toHaveBeenCalled()
  })

  it('o turno não lê mensagem em avaliação nem ignorada', async () => {
    const { AgentSession } = await import('@/lib/db/models/AgentSession')
    vi.spyOn(AgentSession, 'findOne').mockReturnValue(chain(() => ({ _id: 's1', status: 'ativo', turno: { token: 't1' } })) as never)
    mocks.history = []
    await runScheduledTurn('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1' as never, 's1' as never, 't1').catch(() => null)
    const filter = JSON.stringify(mocks.finds.find((item) => item.direcao === 'entrada'))
    expect(filter).toContain('{"agenteRobo.status":{"$nin":["avaliando","ignorada"]}}')
    // F2: "avaliando" antigo (processo reiniciado no meio da checagem) volta a entrar no turno.
    expect(filter).toContain('{"agenteRobo.status":"avaliando","agenteRobo.em":{"$lt":')
  })

  it('F1: liberada depois da última resposta entra no turno mesmo recebida antes dela', async () => {
    const { AgentSession } = await import('@/lib/db/models/AgentSession')
    const { Message } = await import('@/lib/db/models/Message')
    vi.spyOn(AgentSession, 'findOne').mockReturnValue(chain(() => ({ _id: 's1', status: 'ativo', turno: { token: 't1' } })) as never)
    const lastOut = new Date('2026-11-27T14:30:00-03:00')
    vi.spyOn(Message, 'findOne').mockReturnValue(chain(() => ({ enviadaEm: lastOut })) as never)
    await runScheduledTurn('aaaaaaaaaaaaaaaaaaaaaaaa', 'conv1' as never, 's1' as never, 't1').catch(() => null)
    const filter = mocks.finds.find((item) => item.direcao === 'entrada') as { $and: unknown[] }
    expect(filter.$and[1]).toEqual({ $or: [{ enviadaEm: { $gt: lastOut } }, { 'agenteRobo.status': 'liberada', 'agenteRobo.em': { $gt: lastOut } }] })
  })

  it('F2: falha ao gravar o veredito não deixa a mensagem presa em "avaliando"', async () => {
    const { Message } = await import('@/lib/db/models/Message')
    vi.mocked(Message.updateOne).mockImplementationOnce((async (_f: unknown, update: Record<string, unknown>) => mocks.messageUpdates.push(update)) as never).mockRejectedValueOnce(new Error('mongo caiu'))
    await expect(handleInboundForAgent(mocks.conversation as never, text('Olá, como posso ajudar?') as never)).rejects.toThrow('mongo caiu')
    expect(mocks.messageUpdates[0]).toMatchObject({ $set: { agenteRobo: { status: 'avaliando' } } })
    expect(vi.mocked(Message.updateOne).mock.calls.at(-1)![1]).toMatchObject({ $set: { agenteRobo: { status: 'liberada', ia: { resposta: 'indisponivel', falha: 'Checagem de robô interrompida' } } } })
  })
})
