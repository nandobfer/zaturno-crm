import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SALES_AGENT_CONFIG } from '@/features/sales-agent/schemas'

/**
 * ZC-70: cada resposta do Simulador gera exatamente um registro em `sales_agent_simulation_logs`, com o máximo de
 * informação técnica; falhas depois da autorização também (R2); falhar ao gravar nunca muda a resposta.
 */

const mocks = vi.hoisted(() => {
  const writes = vi.fn()
  return {
  spyModel: () => ({ create: writes, insertMany: writes, updateOne: writes, updateMany: writes, findOneAndUpdate: writes, bulkWrite: writes }),
  writes,
  create: vi.fn(),
  client: null as null | Record<string, unknown>,
  owner: vi.fn(),
  tasks: [] as Array<Promise<unknown>>,
  warn: vi.fn(),
  available: vi.fn(),
  assert: vi.fn(),
  decide: vi.fn(),
  check: vi.fn(),
  feature: { provider: 'gemini', model: 'm', variant: null, temperature: 0.2, maxOutputTokens: 800, fallbacks: [], timeoutSeconds: 30, jev: { enabled: false, model: null, fallbacks: [] }, simulatorLogDays: 3 } as Record<string, unknown>,
  }
})

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: vi.fn(() => ({ select: () => ({ lean: async () => mocks.client }) })) } }))
vi.mock('@/lib/db/models/SalesAgentSimulationLog', () => ({ SalesAgentSimulationLog: { create: mocks.create } }))
vi.mock('@/lib/db/models/Conversation', async (orig) => ({ ...(await orig<object>()), Conversation: mocks.spyModel() }))
vi.mock('@/lib/db/models/Lead', async (orig) => ({ ...(await orig<object>()), Lead: mocks.spyModel() }))
vi.mock('@/lib/db/models/Quote', async (orig) => ({ ...(await orig<object>()), Quote: mocks.spyModel() }))
vi.mock('@/lib/db/models/Proposal', async (orig) => ({ ...(await orig<object>()), Proposal: mocks.spyModel() }))
vi.mock('@/lib/db/models/AgentSession', async (orig) => ({ ...(await orig<object>()), AgentSession: mocks.spyModel() }))
vi.mock('@/lib/db/models/Message', async (orig) => ({ ...(await orig<object>()), Message: mocks.spyModel() }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: (_label: string, task: () => Promise<unknown>) => { mocks.tasks.push(task()) } }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: mocks.warn, info: vi.fn(), error: vi.fn(), debug: vi.fn() }), logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/ai/server/settings', () => ({ loadAiFeature: vi.fn(async () => ({ settings: mocks.feature })) }))
vi.mock('@/features/sales-agent/services/settings-service', () => ({
  assertCanConfigure: mocks.assert,
  salesAgentAiAvailability: mocks.available,
  loadSalesAgentSettings: vi.fn(async () => ({ ativo: true, config: DEFAULT_SALES_AGENT_CONFIG, updatedAt: null })),
}))
vi.mock('@/features/sales-agent/services/context-service', () => ({
  segmentFor: vi.fn(async () => 'prospect'),
  buildAgentContext: vi.fn(async ({ configOverride }: { configOverride?: typeof DEFAULT_SALES_AGENT_CONFIG }) => ({
    context: { empresa: { nome: 'Zaturno' }, config: configOverride ?? DEFAULT_SALES_AGENT_CONFIG, maxMessageLength: 700, contato: {}, perfil: { grupo: 'jogadas', indisponivel: false, frota: [] }, historico: [], fichas: [] },
    catalog: { search: async () => ({ produtos: [], relaxado: false }), byIds: async () => [] },
  })),
}))
vi.mock('@/features/conversations/services/conversation-assignment', () => ({ decideConversationOwner: mocks.owner }))
vi.mock('@/features/sales-agent/knowledge/search-service', () => ({ createKnowledgePort: () => null }))
vi.mock('@/features/sales-agent/services/commerce-service', () => ({ createCommercePort: () => null }))

import { setSimulatorBrain, setSimulatorRobotPortFactory, simulateTurn } from '@/features/sales-agent/services/simulator-service'
import { DomainError } from '@/lib/auth/company-route'
import { EMPTY_STATE } from '@/features/sales-agent/engine/types'
import { AuthorizationError } from '@/lib/auth/errors'

const ctx = { companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', auth: { userId: 'u1', roles: [{ id: 'r1', slug: 'admin', nome: 'Administrador' }], viewAs: null } } as never
const decision = { mensagens: ['Qual a medida?'], qualificacao: [], produtosConsiderados: [], escolhidos: [], jogadas: [], passagem: null, entendeu: true, foraDoEscopo: false, insatisfeito: false, novaInformacaoObrigatoria: true, midiaIlegivel: null }
const attempt = { provider: 'gemini', model: 'm', variant: null, reserva: false, ok: true, erro: null, falha: null, durationMs: 12, tokens: { input: 500, noCache: null, cacheRead: null, cacheWrite: null, output: 40, reasoning: null }, costUsd: 0.002, custo: null, passos: [{ ferramentas: [{ nome: 'interpretar_mensagem', entrada: { intencao: 'produto' }, saida: { resultados: [] }, durationMs: 40 }], texto: '', finishReason: 'tool-calls', tokens: {} }] }
const withRobot = (robo: { ignorar: boolean; confirmarIa: boolean }) => ({ ...DEFAULT_SALES_AGENT_CONFIG, geral: { ...DEFAULT_SALES_AGENT_CONFIG.geral, nome: 'Luna' }, assuntos: { ...DEFAULT_SALES_AGENT_CONFIG.assuntos, robo } })

const flush = async () => {
  await Promise.all(mocks.tasks)
}
const logged = () => mocks.create.mock.calls.map((call) => call[0] as Record<string, ReturnType<typeof JSON.parse>>)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tasks.length = 0
  mocks.client = null
  mocks.owner.mockResolvedValue({ tipo: 'bolsao' })
  mocks.feature.simulatorLogDays = 3
  mocks.create.mockResolvedValue({})
  mocks.available.mockResolvedValue({ available: true, reason: null })
  mocks.assert.mockResolvedValue(undefined)
  mocks.decide.mockResolvedValue({ ok: true, decision })
  mocks.check.mockResolvedValue({ ok: true, resposta: 'nao', valor: 0.1, modelo: 'jev-1' })
  setSimulatorBrain((settings) => ({
    decide: async (request) => {
      settings.observe?.onPrompt({ instrucoes: 'INSTRUCOES-BASE', prompt: 'PROMPT DO TURNO' })
      settings.observe?.onAttempt(attempt as never)
      return mocks.decide(request)
    },
  }))
  setSimulatorRobotPortFactory(() => ({ fonte: 'jev', check: mocks.check }) as never)
})

describe('Simulador — log de cada turno (ZC-70)', () => {
  it('turno completo: um registro com entrada, configuração, prompt, decisão, tentativas, trilha e estados', async () => {
    const config = { ...DEFAULT_SALES_AGENT_CONFIG, geral: { ...DEFAULT_SALES_AGENT_CONFIG.geral, nome: 'Luna' } }
    const before = Date.now()
    const result = await simulateTurn(ctx, { mensagem: 'tem pneu 295?', config, sessaoId: 'sess-1', turno: 2 })
    await flush()
    expect(mocks.create).toHaveBeenCalledTimes(1)
    const doc = logged()[0]!
    expect(String(doc.companyId)).toBe('aaaaaaaaaaaaaaaaaaaaaaaa')
    expect(doc).toMatchObject({ userId: 'u1', perfis: ['Administrador'], sessaoId: 'sess-1', turno: 2, configOrigem: 'editor', falha: null, truncado: false })
    expect(doc.entrada).toMatchObject({ tipo: 'texto', mensagem: 'tem pneu 295?', clientId: null, grupo: 'jogadas', segmento: 'prospect', perfilIndisponivel: false, estadoEntrada: EMPTY_STATE })
    expect(doc.config.geral.nome).toBe('Luna')
    expect(doc.configHash).toMatch(/^[a-f0-9]{64}$/)
    expect(doc.configDiff).toEqual([{ caminho: 'geral.nome', salvo: DEFAULT_SALES_AGENT_CONFIG.geral.nome, usado: 'Luna' }])
    expect(doc.modelo).toMatchObject({ provider: 'gemini', model: 'm', temperature: 0.2, maxOutputTokens: 800, timeoutSeconds: 30 })
    expect(doc.chamadas).toHaveLength(1)
    expect(doc.chamadas[0]).toMatchObject({ ordem: 1, instrucoes: 'INSTRUCOES-BASE', prompt: 'PROMPT DO TURNO', decisao: decision, erro: null })
    expect(doc.chamadas[0].tentativas[0].passos[0].ferramentas[0]).toEqual({ nome: 'interpretar_mensagem', entrada: { intencao: 'produto' }, saida: { resultados: [] }, durationMs: 40 })
    expect(doc.tokensTotal).toEqual({ entrada: 500, saida: 40 })
    expect(doc.custoTotalUsd).toBeCloseTo(0.002)
    expect(doc.resultado.mensagens).toEqual(result.mensagens)
    expect(doc.resultado.estadoSaida).toEqual(result.estado)
    expect(doc.resultado.painel).toMatchObject({ gatilho: null, erro: null })
    // Retenção lida da integração no momento da gravação (3 dias).
    const purge = (doc.purgeAt as Date).getTime() - (doc.createdAt as Date).getTime()
    expect(purge).toBe(3 * 24 * 60 * 60 * 1000)
    expect((doc.createdAt as Date).getTime()).toBeGreaterThanOrEqual(before)
  })

  it('robô ignorado: o registro sai sem chamada ao modelo e com o estado de saída igual ao de entrada', async () => {
    const result = await simulateTurn(ctx, { tipo: 'nao_suportada', config: withRobot({ ignorar: true, confirmarIa: true }) })
    await flush()
    expect(result.mensagens).toEqual([])
    expect(mocks.create).toHaveBeenCalledTimes(1)
    const doc = logged()[0]!
    expect(doc.resultado.painel.robo).toMatchObject({ ignorada: true })
    expect(doc.chamadas).toEqual([])
    expect(doc.resultado.estadoSaida).toEqual(doc.entrada.estadoEntrada)
    expect(doc.ferramentas[0]).toMatchObject({ ferramenta: 'checagem_robo' })
    // F4: a entrada sem texto registra a origem (ação de botão ou lista do Simulador).
    expect(doc.entrada).toMatchObject({ tipo: 'nao_suportada', mensagem: '', motivo: 'mensagem_interativa_botao_ou_lista' })
    expect(typeof doc.sessaoId).toBe('string')
  })

  it('erro do provedor: um registro com a passagem por agente indisponível e o erro na trilha e na chamada', async () => {
    mocks.decide.mockResolvedValue({ ok: false, error: 'Fora do ar' })
    const result = await simulateTurn(ctx, { mensagem: 'oi' })
    await flush()
    expect(result.passagem).not.toBeNull()
    expect(mocks.create).toHaveBeenCalledTimes(1)
    const doc = logged()[0]!
    expect(doc.resultado.painel.erro).toBe('Fora do ar')
    expect(doc.resultado.passagemMotor).toMatchObject({ motivo: 'agente_indisponivel' })
    expect(doc.chamadas.every((call: { erro: string }) => call.erro === 'Fora do ar')).toBe(true)
    expect(doc.configOrigem).toBe('salva')
  })

  it('R2: IA indisponível (409) e cliente inexistente (404) relançam o erro e geram o registro com a falha', async () => {
    mocks.available.mockResolvedValueOnce({ available: false, reason: 'IA fora' })
    await expect(simulateTurn(ctx, { mensagem: 'oi' })).rejects.toMatchObject({ status: 409, code: 'AI_UNAVAILABLE' })
    await expect(simulateTurn(ctx, { mensagem: 'oi', clientId: 'bbbbbbbbbbbbbbbbbbbbbbbb' })).rejects.toBeInstanceOf(DomainError)
    await flush()
    expect(mocks.create).toHaveBeenCalledTimes(2)
    expect(logged()[0]!.falha).toMatchObject({ codigo: 'AI_UNAVAILABLE', status: 409, mensagem: 'IA fora', etapa: 'disponibilidade' })
    expect(logged()[1]!.falha).toMatchObject({ status: 404, etapa: 'cliente' })
    expect(logged()[1]!.resultado).toBeNull()
  })

  it('entrada em texto não tem motivo de não suportada', async () => {
    await simulateTurn(ctx, { mensagem: 'oi' })
    await flush()
    expect(logged()[0]!.entrada.motivo).toBeNull()
  })

  it('falha depois do motor (passagem): o registro guarda a falha E a trilha que o motor já produziu', async () => {
    mocks.client = { _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', razaoSocial: 'Transportes X', nomeFantasia: '' }
    mocks.owner.mockRejectedValueOnce(new Error('Falha ao decidir o responsável'))
    const estado = { ...EMPTY_STATE, contadores: { ...EMPTY_STATE.contadores, midiaNaoSuportada: 1 } }
    await expect(simulateTurn(ctx, { tipo: 'nao_suportada', clientId: 'bbbbbbbbbbbbbbbbbbbbbbbb', estado, config: withRobot({ ignorar: false, confirmarIa: false }) })).rejects.toThrow('Falha ao decidir o responsável')
    await flush()
    expect(mocks.create).toHaveBeenCalledTimes(1)
    const doc = logged()[0]!
    expect(doc.falha).toMatchObject({ mensagem: 'Falha ao decidir o responsável', etapa: 'passagem' })
    expect(doc.resultado.passagemMotor).toMatchObject({ motivo: 'midia_nao_suportada' })
    expect(doc.resultado.estadoSaida.contadores.midiaNaoSuportada).toBe(2)
    expect(doc.resultado.mensagens).toEqual([])
    expect(doc.resultado.painel).toMatchObject({ gatilho: expect.any(String), segmento: 'prospect', grupo: 'jogadas' })
    expect(Array.isArray(doc.ferramentas)).toBe(true)
  })

  it('R2: sem permissão (403) não gera registro', async () => {
    mocks.assert.mockRejectedValueOnce(new AuthorizationError(403))
    await expect(simulateTurn(ctx, { mensagem: 'oi' })).rejects.toBeInstanceOf(AuthorizationError)
    await flush()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('falha ao gravar: a resposta é a mesma e vira aviso no log do servidor', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-27T12:00:00Z'))
    const ok = await simulateTurn(ctx, { mensagem: 'tem pneu?' })
    await flush()
    mocks.create.mockRejectedValueOnce(new Error('Mongo fora'))
    const failing = await simulateTurn(ctx, { mensagem: 'tem pneu?' })
    await flush()
    vi.useRealTimers()
    expect(failing).toEqual(ok)
    expect(mocks.warn).toHaveBeenCalledWith(expect.objectContaining({ err: 'Mongo fora' }), expect.stringContaining('log do Simulador'))
  })

  it('o log é a única gravação: conversa, mensagem, lead, cotação, proposta e sessão não são tocadas', async () => {
    await simulateTurn(ctx, { mensagem: 'quero 2 pneus', config: withRobot({ ignorar: true, confirmarIa: false }) })
    await flush()
    expect(mocks.writes).not.toHaveBeenCalled()
    expect(mocks.create).toHaveBeenCalledTimes(1)
  })

  it('retenção sem valor na integração: 7 dias', async () => {
    delete mocks.feature.simulatorLogDays
    await simulateTurn(ctx, { mensagem: 'oi' })
    await flush()
    const doc = logged()[0]!
    expect((doc.purgeAt as Date).getTime() - (doc.createdAt as Date).getTime()).toBe(7 * 24 * 60 * 60 * 1000)
  })
})
