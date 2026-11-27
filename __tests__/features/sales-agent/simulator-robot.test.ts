import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SALES_AGENT_CONFIG } from '@/features/sales-agent/schemas'

/** ZC-69: o Simulador roda a MESMA checagem de robô, com a configuração em edição, e mostra o motivo na trilha. */

const mocks = vi.hoisted(() => ({ decide: vi.fn(), check: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: vi.fn() } }))
vi.mock('@/features/ai/server/settings', () => ({ loadAiFeature: vi.fn(async () => ({ settings: { provider: 'gemini', model: 'm', variant: null, fallbacks: [], timeoutSeconds: 30, jev: { enabled: false, model: null, fallbacks: [] } } })) }))
vi.mock('@/features/sales-agent/services/settings-service', () => ({ assertCanConfigure: vi.fn(), salesAgentAiAvailability: vi.fn(async () => ({ available: true, reason: null })) }))
vi.mock('@/features/sales-agent/services/context-service', () => ({
  segmentFor: vi.fn(async () => 'prospect'),
  buildAgentContext: vi.fn(async ({ configOverride }: { configOverride?: typeof DEFAULT_SALES_AGENT_CONFIG }) => ({
    context: { empresa: { nome: 'Zaturno' }, config: configOverride ?? DEFAULT_SALES_AGENT_CONFIG, maxMessageLength: 700, contato: {}, perfil: { grupo: 'jogadas', indisponivel: false, frota: [] }, historico: [], fichas: [] },
    catalog: { search: async () => ({ produtos: [], relaxado: false }), byIds: async () => [] },
  })),
}))
vi.mock('@/features/sales-agent/knowledge/search-service', () => ({ createKnowledgePort: () => null }))
vi.mock('@/features/sales-agent/services/commerce-service', () => ({ createCommercePort: () => null }))

import { setSimulatorBrain, setSimulatorRobotPortFactory, simulateTurn } from '@/features/sales-agent/services/simulator-service'
import { EMPTY_STATE } from '@/features/sales-agent/engine/types'

const ctx = { companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa' } as never
const reply = { ok: true, decision: { mensagens: ['Qual a medida?'], qualificacao: [], produtosConsiderados: [], escolhidos: [], jogadas: [], passagem: null, entendeu: true, foraDoEscopo: false, insatisfeito: false, novaInformacaoObrigatoria: true, midiaIlegivel: null } }
const withRobot = (robo: { ignorar: boolean; confirmarIa: boolean }) => ({ ...DEFAULT_SALES_AGENT_CONFIG, geral: { ...DEFAULT_SALES_AGENT_CONFIG.geral, nome: 'Luna' }, assuntos: { ...DEFAULT_SALES_AGENT_CONFIG.assuntos, robo } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.decide.mockResolvedValue(reply)
  mocks.check.mockResolvedValue({ ok: true, resposta: 'nao', valor: 0.1, modelo: 'jev-1' })
  setSimulatorBrain(() => ({ decide: mocks.decide }))
  setSimulatorRobotPortFactory(() => ({ fonte: 'jev', check: mocks.check }))
})

describe('Simulador — mensagens de robô', () => {
  it('mensagem de botão ou lista: o agente não responde, o estado não muda e o motivo vai à trilha', async () => {
    const result = await simulateTurn(ctx, { tipo: 'nao_suportada', config: withRobot({ ignorar: true, confirmarIa: true }) })
    expect(result.mensagens).toEqual([])
    expect(result.passagem).toBeNull()
    expect(result.estado).toEqual(EMPTY_STATE)
    expect(result.painel.robo).toMatchObject({ ignorada: true, motivo: 'nao_suportada' })
    expect(result.painel.ferramentas[0]).toMatchObject({ ferramenta: 'checagem_robo', resultado: expect.stringContaining('mensagem de botão ou lista') })
    expect(mocks.decide).not.toHaveBeenCalled()
  })

  it('texto de menu também é ignorado; texto normal é respondido com a checagem da IA na trilha', async () => {
    expect((await simulateTurn(ctx, { mensagem: 'Escolha uma opção: 1 Vendas', config: withRobot({ ignorar: true, confirmarIa: true }) })).painel.robo?.motivo).toBe('menu')
    const normal = await simulateTurn(ctx, { mensagem: 'tem pneu 295?', config: withRobot({ ignorar: true, confirmarIa: true }) })
    expect(normal.mensagens.length).toBeGreaterThan(0)
    expect(normal.painel.ferramentas[0]).toMatchObject({ ferramenta: 'checagem_robo', resultado: 'IA: não é robô 10% — respondeu' })
  })

  it('a repetição compara com a última fala do cliente no histórico simulado', async () => {
    const historico = [{ autor: 'cliente' as const, texto: 'Obrigado pelo contato, retornaremos em breve' }, { autor: 'agente' as const, texto: 'Olá!' }]
    const result = await simulateTurn(ctx, { mensagem: 'Obrigado pelo contato, retornaremos em breve', historico, config: withRobot({ ignorar: true, confirmarIa: false }) })
    expect(result.painel.robo?.motivo).toBe('repetida')
  })

  it('opção desligada: responde como hoje, inclusive à mensagem de botão ou lista', async () => {
    const result = await simulateTurn(ctx, { tipo: 'nao_suportada', config: withRobot({ ignorar: false, confirmarIa: true }) })
    expect(result.mensagens.length).toBeGreaterThan(0)
    expect(result.painel.robo).toBeNull()
    expect(mocks.check).not.toHaveBeenCalled()
  })
})
