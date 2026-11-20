import { describe, expect, it, vi } from 'vitest'
import { checkSubstitutes, runAgentTurn, TECHNICAL_QUESTION_HINT } from '@/features/sales-agent/engine/run-turn'
import { buildInstructions } from '@/features/sales-agent/engine/prompt'
import { knowledgeToolFor, substituteToolFor } from '@/features/sales-agent/engine/ai-brain'
import { EMPTY_STATE, type AgentBrain, type AgentContext, type BrainDecision, type BrainRequest, type CatalogPort, type CatalogProduct, type CommercePort, type ContactMemoryPort, type KnowledgePort } from '@/features/sales-agent/engine/types'
import { SUBSTITUTE_TOOL } from '@/features/sales-agent/constants'
import { KNOWLEDGE_RULE, KNOWLEDGE_TOOL } from '@/features/sales-agent/knowledge/constants'
import { DEFAULT_SALES_AGENT_CONFIG } from '@/features/sales-agent/schemas'
import { handoffMessage } from '@/features/sales-agent/utils/rules'
import { substituteCandidates } from '@/features/sales-agent/utils/substitutes'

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

const atributos = [
  { chave: 'medida', rotulo: 'Medida', tipo: 'lista', opcoes: [] },
  { chave: 'aplicacao', rotulo: 'Aplicação', tipo: 'lista', opcoes: [] },
]

const context = (patch: Partial<AgentContext> = {}, substitutoAtributos: string[] = []): AgentContext => ({
  empresa: { nome: 'Acme' },
  config: { ...DEFAULT_SALES_AGENT_CONFIG, geral: { ...DEFAULT_SALES_AGENT_CONFIG.geral, nome: 'Ana' }, conhecimento: { familiaAtributo: null, substitutoAtributos } },
  instrucoesBase: 'Base',
  maxMessageLength: 700,
  memorias: { globais: [], empresa: [], contato: [] },
  fichas: [],
  atributos,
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

const product = (id: string, medida: string, aplicacao: string): CatalogProduct => ({ id, nome: `Pneu ${id} ${medida}`, descricao: '', categoria: 'Pneus', familia: null, atributos: { Medida: medida, Aplicação: aplicacao } })
const products = [product('p1', '295/80R22.5', 'Rodoviário'), product('p2', '295/80R22.5', 'Rodoviário'), product('p3', '275/80R22.5', 'Rodoviário'), product('p4', '295/80R22.5', 'Rodoviário')]
const catalog: CatalogPort = {
  search: async () => ({ produtos: [], relaxado: false }),
  byIds: async (ids) => products.filter((item) => ids.includes(item.id)),
  all: () => products,
}
const memory: ContactMemoryPort = { create: vi.fn(), update: vi.fn(), remove: vi.fn() }
/** Estoque: p1 (o pedido) e p4 sem estoque; os demais disponíveis. */
const commerce: CommercePort = {
  prices: vi.fn(async () => []),
  previewQuote: vi.fn(async () => ({ ok: false as const, motivo: '—' })),
  stock: vi.fn(async (ids: readonly string[]) => ids.map((id) => ({ id, nome: id, resposta: id === 'p1' || id === 'p4' ? ('sem_estoque' as const) : ('disponivel' as const) }))),
}
const text = (texto: string) => [{ tipo: 'texto' as const, texto, arquivo: null }]
const knowledge: KnowledgePort = { search: vi.fn(async () => [{ documento: 'Folheteria Michelin', origem: 'Página 3', texto: 'X Multi Z: uso rodoviário' }]) }

describe('consulta à base de conhecimento (issue #285)', () => {
  it('a ferramenta e a regra só entram com documento ativo e lido', () => {
    expect(knowledgeToolFor({ context: context(), knowledge, onTool: vi.fn() } as unknown as BrainRequest)).toEqual({})
    expect(buildInstructions(context())).not.toContain(KNOWLEDGE_TOOL)
    expect(Object.keys(knowledgeToolFor({ context: context({ baseConhecimento: true }), knowledge, onTool: vi.fn() } as unknown as BrainRequest))).toEqual([KNOWLEDGE_TOOL])
    const prompt = buildInstructions(context({ baseConhecimento: true }))
    expect(prompt).toContain(KNOWLEDGE_RULE)
    expect(prompt).toContain('pergunta_tecnica_sem_resposta')
  })

  it('a consulta devolve só origem e texto ao modelo; o nome do documento vai ao rastro do Simulador', async () => {
    const brain: AgentBrain = {
      decide: vi.fn(async (request: BrainRequest) => {
        await request.knowledge!.search({ pergunta: 'pneu para Ceasa', termos: ['Ceasa'], produtos: [] })
        return { ok: true as const, decision: decision() }
      }),
    }
    const result = await runAgentTurn({ context: context({ baseConhecimento: true }), state: EMPTY_STATE, incoming: text('entrego verdura no Ceasa') }, { brain, catalog, memory, knowledge })
    expect(result.trace.documentos).toEqual(['Folheteria Michelin'])
    const onTool = vi.fn()
    const tools = knowledgeToolFor({ context: context({ baseConhecimento: true }), knowledge, onTool } as unknown as BrainRequest)
    const out = await (tools[KNOWLEDGE_TOOL] as unknown as { execute: (input: unknown, options: unknown) => Promise<{ trechos: unknown[] }> }).execute({ pergunta: 'x', termos: [], produtos: [] }, {})
    expect(out.trechos).toEqual([{ origem: 'Página 3', texto: 'X Multi Z: uso rodoviário' }])
    expect(onTool).toHaveBeenCalledWith(expect.objectContaining({ ferramenta: KNOWLEDGE_TOOL, resultado: 'Folheteria Michelin (Página 3)' }))
  })

  it('pergunta técnica sem consultar a base: o CRM manda consultar antes de passar', async () => {
    const decide = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, decision: decision({ mensagens: [], passagem: { motivo: 'pergunta_tecnica_sem_resposta', assunto: null } }) })
      .mockResolvedValueOnce({ ok: true, decision: decision({ mensagens: ['Esse modelo é para uso rodoviário.'] }) })
    const result = await runAgentTurn({ context: context({ baseConhecimento: true }), state: EMPTY_STATE, incoming: text('qual o índice de carga?') }, { brain: { decide }, catalog, memory, knowledge })
    expect(decide).toHaveBeenCalledTimes(2)
    expect(decide.mock.calls[1]![0].dica).toBe(TECHNICAL_QUESTION_HINT)
    expect(result.passagem).toBeNull()
    expect(result.mensagens).toContain('Esse modelo é para uso rodoviário.')
  })

  it('pergunta técnica sem resposta, com o gatilho ligado: passa com a mensagem de que vai confirmar', async () => {
    const decide = vi.fn().mockResolvedValue({ ok: true, decision: decision({ mensagens: [], passagem: { motivo: 'pergunta_tecnica_sem_resposta', assunto: null } }) })
    const result = await runAgentTurn({ context: context(), state: EMPTY_STATE, incoming: text('qual o índice de carga?') }, { brain: { decide }, catalog, memory })
    expect(result.passagem).toEqual({ motivo: 'pergunta_tecnica_sem_resposta', assunto: null })
    expect(handoffMessage({ sellerFirstName: 'Rui', now: new Date('2026-11-16T14:00:00Z'), motivo: 'pergunta_tecnica_sem_resposta' })).toMatch(/^Vou confirmar essa informação com o vendedor Rui/)
  })

  it('gatilho desligado: o agente avisa que não tem a informação e não passa', async () => {
    const config = { ...DEFAULT_SALES_AGENT_CONFIG.assuntos, gatilhos: { ...DEFAULT_SALES_AGENT_CONFIG.assuntos.gatilhos, pergunta_tecnica_sem_resposta: false } }
    const ctx = context()
    ctx.config = { ...ctx.config, assuntos: config }
    const decide = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, decision: decision({ mensagens: [], passagem: { motivo: 'pergunta_tecnica_sem_resposta', assunto: null } }) })
      .mockResolvedValueOnce({ ok: true, decision: decision({ mensagens: ['Não tenho essa informação.'] }) })
    const result = await runAgentTurn({ context: ctx, state: EMPTY_STATE, incoming: text('qual o índice de carga?') }, { brain: { decide }, catalog, memory })
    expect(result.passagem).toBeNull()
    expect(buildInstructions(ctx)).toContain('diga que não tem essa informação e siga o atendimento')
  })
})

describe('substituto quando não há estoque (issue #285)', () => {
  it('sem atributos configurados, a ferramenta não existe', () => {
    expect(substituteToolFor({ context: context({ estoque: true }), substitutes: null, onTool: vi.fn() } as unknown as BrainRequest)).toEqual({})
  })

  it('só produtos com a MESMA medida e aplicação, com estoque, e nunca o próprio pedido', async () => {
    let found: Awaited<ReturnType<NonNullable<BrainRequest['substitutes']>['find']>> | null = null
    const brain: AgentBrain = {
      decide: vi.fn(async (request: BrainRequest) => {
        found = await request.substitutes!.find({ produtoId: 'p1', atributos: null })
        return { ok: true as const, decision: decision({ escolhidos: [{ productId: 'p2', quantidade: 2, ofertaExtra: true }], produtosConsiderados: ['p2'] }) }
      }),
    }
    const result = await runAgentTurn({ context: context({ estoque: true }, ['medida', 'aplicacao']), state: EMPTY_STATE, incoming: text('tem o p1?') }, { brain, catalog, memory, commerce })
    expect(found).toMatchObject({ ok: true, referencia: 'p1', atributos: { Medida: '295/80R22.5', Aplicação: 'Rodoviário' } })
    // p3 é de outra medida; p4 está sem estoque.
    expect((found as unknown as { substitutos: CatalogProduct[] }).substitutos.map((item) => item.id)).toEqual(['p2'])
    // O substituto não conta como a oferta extra do atendimento.
    expect(result.state.escolhidos).toEqual([expect.objectContaining({ productId: 'p2', ofertaExtra: false })])
  })

  it('medida diferente escolhida pelo modelo como substituto não é registrada', () => {
    const map = new Map(products.map((item) => [item.id, item]))
    const uses = [{ referencia: 'p1', atributos: { Medida: '295/80R22.5', Aplicação: 'Rodoviário' }, ids: new Set(['p2']) }]
    const checked = checkSubstitutes(decision({ escolhidos: [{ productId: 'p3', quantidade: 1, ofertaExtra: false }, { productId: 'p1', quantidade: 1, ofertaExtra: false }] }), uses, map, new Set())
    expect(checked.decision.escolhidos.map((item) => item.productId)).toEqual(['p1'])
    expect(checked.removidos).toEqual(['Pneu p3 275/80R22.5'])
  })

  it('empresa sem fonte de estoque: com o produto no catálogo não há substituto; com o modelo inexistente, sim', async () => {
    const results: unknown[] = []
    const brain: AgentBrain = {
      decide: vi.fn(async (request: BrainRequest) => {
        results.push(await request.substitutes!.find({ produtoId: 'p1', atributos: null }))
        results.push(await request.substitutes!.find({ produtoId: null, atributos: { medida: '275/80R22.5', aplicação: 'rodoviário' } }))
        return { ok: true as const, decision: decision() }
      }),
    }
    await runAgentTurn({ context: context({}, ['medida', 'aplicacao']), state: EMPTY_STATE, incoming: text('tem o X Line?') }, { brain, catalog, memory })
    expect(results[0]).toMatchObject({ ok: false })
    expect(results[1]).toMatchObject({ ok: true, substitutos: [expect.objectContaining({ id: 'p3' })] })
  })

  it('sem o valor de um atributo exigido, não há substituto', () => {
    expect(substituteCandidates(products, {}, null)).toEqual([])
    expect(buildInstructions(context({ estoque: true }, ['medida']))).toContain(SUBSTITUTE_TOOL)
  })
})
