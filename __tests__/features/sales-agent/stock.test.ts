import { describe, expect, it, vi } from 'vitest'
import { runAgentTurn } from '@/features/sales-agent/engine/run-turn'
import { buildInstructions } from '@/features/sales-agent/engine/prompt'
import { stockToolFor } from '@/features/sales-agent/engine/ai-brain'
import { EMPTY_STATE, type AgentBrain, type AgentContext, type BrainDecision, type BrainRequest, type CatalogPort, type CommercePort, type ContactMemoryPort } from '@/features/sales-agent/engine/types'
import { STOCK_RULE, STOCK_TOOL, STOCK_UNAVAILABLE_REPLY } from '@/features/sales-agent/constants'
import { DEFAULT_SALES_AGENT_CONFIG } from '@/features/sales-agent/schemas'
import { fixedRules } from '@/features/sales-agent/utils/rules'

const decision = (patch: Partial<BrainDecision> = {}): BrainDecision => ({
  mensagens: ['Posso ajudar com mais algo?'],
  qualificacao: [],
  produtosConsiderados: [],
  escolhidos: [],
  jogadas: [],
  passagem: null,
  entendeu: true,
  foraDoEscopo: false,
  insatisfeito: false,
  novaInformacaoObrigatoria: false,
  midiaIlegivel: null,
  ...patch,
})

const context = (patch: Partial<AgentContext> = {}): AgentContext => ({
  empresa: { nome: 'Acme' },
  config: { ...DEFAULT_SALES_AGENT_CONFIG, geral: { ...DEFAULT_SALES_AGENT_CONFIG.geral, nome: 'Ana' } },
  instrucoesBase: 'Base',
  maxMessageLength: 700,
  memorias: { globais: [], empresa: [], contato: [] },
  fichas: [],
  atributos: [],
  familiaRotulo: null,
  contato: { nome: 'João Silva', primeiroNome: 'João', identificado: true, cargo: null },
  cliente: { nome: 'Transportes X', cidade: 'Cascavel', uf: 'PR' },
  lead: { etapa: 'lead' },
  campanha: null,
  perfil: { segmento: 'recorrente', grupo: 'jogadas', indisponivel: false, ultimaCompra: null, maisComprados: [], compras: [], frota: [] },
  historico: [],
  cotacaoIndisponivel: null,
  ...patch,
})

const catalog: CatalogPort = {
  search: async () => ({ produtos: [], relaxado: false }),
  byIds: async (ids) => ids.map((id) => ({ id, nome: `Produto ${id}`, descricao: '', categoria: '', familia: null, atributos: {} })),
}
const memory: ContactMemoryPort = { create: vi.fn(), update: vi.fn(), remove: vi.fn() }
const brainOf = (...results: BrainDecision[]): AgentBrain => {
  const queue = [...results]
  return { decide: vi.fn(async () => ({ ok: true as const, decision: queue.shift() ?? decision() })) }
}
const commerce = (resposta: 'disponivel' | 'sem_estoque' | 'indeterminado'): CommercePort => ({
  prices: vi.fn(async () => []),
  previewQuote: vi.fn(async () => ({ ok: false as const, motivo: '—' })),
  stock: vi.fn(async (ids: readonly string[]) => ids.map((id) => ({ id, nome: 'Pneu 295', resposta }))),
})
const text = (texto: string) => [{ tipo: 'texto' as const, texto, arquivo: null }]

type Executable = { execute: (input: { produtos: string[] }, options: unknown) => Promise<{ estoque: Array<Record<string, unknown>>; orientacao: string }> }

describe('Agente Vendedor e o estoque (issue #116)', () => {
  it('empresa sem fonte de estoque: sem ferramenta, sem seção nem gatilho de estoque (critério 1)', () => {
    const prompt = buildInstructions(context())
    expect(prompt).not.toContain(STOCK_TOOL)
    expect(prompt).not.toContain('consulta_estoque')
    expect(fixedRules(DEFAULT_SALES_AGENT_CONFIG.assuntos)).not.toContain(STOCK_RULE)
    expect(stockToolFor({ context: context(), commerce: commerce('disponivel'), onTool: vi.fn() } as unknown as BrainRequest)).toEqual({})
  })

  it('com fonte: diz só se há ou não, oferece passar para um vendedor e nunca a quantidade', () => {
    const prompt = buildInstructions(context({ estoque: true }))
    expect(prompt).toContain(STOCK_RULE)
    expect(prompt).toContain(`"${STOCK_UNAVAILABLE_REPLY}"`)
    expect(prompt).toContain('pergunte se o cliente quer falar com um vendedor')
    expect(prompt).toContain('consulta_estoque (Consulta de estoque)')
  })

  it('consultar_estoque devolve só a resposta, sem quantidade, e registra a ferramenta (critério 7)', async () => {
    const onTool = vi.fn()
    const tools = stockToolFor({ context: context({ estoque: true }), commerce: commerce('sem_estoque'), onTool } as unknown as BrainRequest)
    const result = await (tools[STOCK_TOOL] as unknown as Executable).execute({ produtos: ['p1'] }, {})
    expect(result.estoque).toEqual([{ id: 'p1', nome: 'Pneu 295', resposta: 'sem_estoque' }])
    expect(result.orientacao).toContain(STOCK_UNAVAILABLE_REPLY)
    expect(JSON.stringify(result.estoque)).not.toMatch(/disponivel"?:\s*\d/)
    expect(onTool).toHaveBeenCalledWith(expect.objectContaining({ ferramenta: STOCK_TOOL, resultado: 'Pneu 295: sem estoque' }))
  })

  it('cliente aceita falar com o vendedor: passa com o motivo Consulta de estoque', async () => {
    const result = await runAgentTurn(
      { context: context({ estoque: true }), state: { ...EMPTY_STATE, apresentado: true }, incoming: text('pode, quero falar') },
      { brain: brainOf(decision({ mensagens: [], passagem: { motivo: 'consulta_estoque', assunto: null } })), catalog, memory, commerce: commerce('sem_estoque') },
    )
    expect(result.passagem).toEqual({ motivo: 'consulta_estoque', assunto: null })
  })

  it('sem fonte de estoque, a passagem por estoque não vale (o agente segue o atendimento)', async () => {
    const result = await runAgentTurn(
      { context: context(), state: { ...EMPTY_STATE, apresentado: true }, incoming: text('tem em estoque?') },
      { brain: brainOf(decision({ mensagens: [], passagem: { motivo: 'consulta_estoque', assunto: null } }), decision({ mensagens: [], passagem: { motivo: 'consulta_estoque', assunto: null } })), catalog, memory },
    )
    expect(result.passagem).toBeNull()
  })
})
