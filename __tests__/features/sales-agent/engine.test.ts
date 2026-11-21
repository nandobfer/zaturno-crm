import { describe, expect, it, vi } from 'vitest'
import { runAgentTurn } from '@/features/sales-agent/engine/run-turn'
import { buildInstructions, buildTurnPrompt } from '@/features/sales-agent/engine/prompt'
import { EMPTY_STATE, type AgentBrain, type AgentContext, type BrainDecision, type BrainRequest, type CatalogPort, type CatalogProduct, type CommercePort, type ContactMemoryPort, type DecisionPort, type DecisionResult } from '@/features/sales-agent/engine/types'
import { commerceToolsFor } from '@/features/sales-agent/engine/ai-brain'
import { UNCONFIRMED_PRICE_REPLY } from '@/features/sales-agent/constants'
import { buildJevTurnQuestions, JEV_TURN_RECORD, parseJevTurnAnswers } from '@/features/sales-agent/utils/jev-turn'
import { formatSimulatedContactBlock } from '@/features/sales-agent/utils/memory-block'
import { DEFAULT_SALES_AGENT_CONFIG } from '@/features/sales-agent/schemas'
import { filterCatalog, toCatalogProduct } from '@/features/sales-agent/services/catalog-service'
import type { CustomFieldDto } from '@/features/custom-fields/types'

const decision = (patch: Partial<BrainDecision> = {}): BrainDecision => ({
  mensagens: ['Qual é a medida?'],
  qualificacao: [],
  produtosConsiderados: [],
  escolhidos: [],
  jogadas: [],
  passagem: null,
  entendeu: true,
  foraDoEscopo: false,
  insatisfeito: false,
  novaInformacaoObrigatoria: true,
  midiaIlegivel: null,
  ...patch,
})

const context = (patch: Partial<AgentContext> = {}): AgentContext => ({
  empresa: { nome: 'Acme' },
  config: { ...DEFAULT_SALES_AGENT_CONFIG, geral: { ...DEFAULT_SALES_AGENT_CONFIG.geral, nome: 'Ana' } },
  instrucoesBase: 'Base',
  maxMessageLength: 700,
  memorias: { permanentes: '', contato: '' },
  fichas: [],
  atributos: [],
  familiaRotulo: null,
  contato: { nome: 'João Silva', primeiroNome: 'João', identificado: true, cargo: null },
  cliente: { nome: 'Transportes X', cidade: 'Goiânia', uf: 'GO' },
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
const brainOf = (...results: Array<BrainDecision | null>): AgentBrain => {
  const queue = [...results]
  return { decide: vi.fn(async () => { const next = queue.shift(); return next ? { ok: true as const, decision: next } : { ok: false as const, error: 'falha' } }) }
}
const text = (texto: string) => [{ tipo: 'texto' as const, texto, arquivo: null }]

describe('runAgentTurn', () => {
  it('apresenta-se na primeira resposta (sem repetir a pergunta do modelo) e registra a qualificação', async () => {
    const result = await runAgentTurn({ context: context(), state: EMPTY_STATE, incoming: text('Preciso de pneu') }, { brain: brainOf(decision({ qualificacao: [{ perguntaId: 'q1', informacao: 'Aplicação', valor: 'Rodoviário', origem: 'texto', confirmada: true }] })), catalog, memory })
    expect(result.mensagens[0]).toBe('Olá, João! Aqui é Ana, assistente virtual da Acme.')
    expect(result.mensagens[1]).toBe('Qual é a medida?')
    expect(result.state.apresentado).toBe(true)
    expect(result.state.qualificacao).toEqual([{ perguntaId: 'q1', informacao: 'Aplicação', valor: 'Rodoviário', origem: 'texto', confirmada: true }])
    expect(result.passagem).toBeNull()
  })

  it('uma saudação só: o cumprimento do modelo na primeira resposta sai (regressão)', async () => {
    const result = await runAgentTurn({ context: context(), state: EMPTY_STATE, incoming: text('Olá') }, { brain: brainOf(decision({ mensagens: ['Olá! Tudo bem? Você já tem um lanche preferido ou quer uma sugestão?'] })), catalog, memory })
    expect(result.mensagens).toEqual(['Olá, João! Aqui é Ana, assistente virtual da Acme.', 'Você já tem um lanche preferido ou quer uma sugestão?'])
    expect(result.mensagens.join(' ').match(/Olá/g)).toHaveLength(1)
  })

  it('modelo só cumprimentou: fica a apresentação com o fecho padrão', async () => {
    const result = await runAgentTurn({ context: context(), state: EMPTY_STATE, incoming: text('oi') }, { brain: brainOf(decision({ mensagens: ['Olá! Tudo bem?'] })), catalog, memory })
    expect(result.mensagens).toEqual(['Olá, João! Aqui é Ana, assistente virtual da Acme. Como posso te ajudar?'])
  })

  it('a partir da segunda resposta o texto do modelo não é mexido', async () => {
    const result = await runAgentTurn({ context: context(), state: { ...EMPTY_STATE, apresentado: true }, incoming: text('oi de novo') }, { brain: brainOf(decision({ mensagens: ['Oi, João! Em que mais posso ajudar?'] })), catalog, memory })
    expect(result.mensagens).toEqual(['Oi, João! Em que mais posso ajudar?'])
  })

  it('"quanto custa?" passa ao vendedor mesmo se o modelo não marcar o gatilho', async () => {
    const result = await runAgentTurn({ context: context(), state: { ...EMPTY_STATE, apresentado: true }, incoming: text('Quanto custa?') }, { brain: brainOf(decision({ mensagens: ['Vou ver'] })), catalog, memory })
    expect(result.passagem).toEqual({ motivo: 'pedido_preco', assunto: null })
    expect(result.mensagens).toEqual([])
  })

  it('nunca envia valor em dinheiro: descarta a resposta e passa por preço', async () => {
    const result = await runAgentTurn({ context: context(), state: { ...EMPTY_STATE, apresentado: true }, incoming: text('E esse aí?') }, { brain: brainOf(decision({ mensagens: ['Esse sai por R$ 1.500'] })), catalog, memory })
    expect(result.passagem?.motivo).toBe('pedido_preco')
    expect(result.mensagens).toEqual([])
  })

  it('IA falhando duas vezes → "Agente indisponível"', async () => {
    const brain = brainOf(null, null)
    const result = await runAgentTurn({ context: context(), state: EMPTY_STATE, incoming: text('oi') }, { brain, catalog, memory })
    expect(brain.decide).toHaveBeenCalledTimes(2)
    expect(result.passagem?.motivo).toBe('agente_indisponivel')
  })

  it('assunto proibido passa com o nome do assunto', async () => {
    const result = await runAgentTurn({ context: context(), state: EMPTY_STATE, incoming: text('e a garantia?') }, { brain: brainOf(decision({ passagem: { motivo: 'assunto_proibido', assunto: 'Garantia' } })), catalog, memory })
    expect(result.trace.gatilho).toBe('Assunto: Garantia')
  })

  it('fora do escopo três vezes seguidas passa ao vendedor', async () => {
    const state = { ...EMPTY_STATE, apresentado: true, contadores: { ...EMPTY_STATE.contadores, foraEscopo: 2 } }
    const result = await runAgentTurn({ context: context(), state, incoming: text('e o futebol?') }, { brain: brainOf(decision({ foraDoEscopo: true })), catalog, memory })
    expect(result.passagem?.motivo).toBe('fora_escopo')
  })

  it('volume igual ou acima do limite passa como "Pedido de volume"', async () => {
    const result = await runAgentTurn({ context: context(), state: { ...EMPTY_STATE, apresentado: true }, incoming: text('quero 24 dessa') }, { brain: brainOf(decision({ produtosConsiderados: ['p1'], escolhidos: [{ productId: 'p1', quantidade: 24, ofertaExtra: false }] })), catalog, memory })
    expect(result.passagem?.motivo).toBe('pedido_volume')
    expect(result.state.escolhidos).toEqual([{ productId: 'p1', nome: 'Produto p1', quantidade: 24, ofertaExtra: false }])
  })

  it('ignora produto que não está no catálogo ativo', async () => {
    const empty: CatalogPort = { search: async () => [], byIds: async () => [] }
    const result = await runAgentTurn({ context: context(), state: { ...EMPTY_STATE, apresentado: true }, incoming: text('esse') }, { brain: brainOf(decision({ escolhidos: [{ productId: 'inventado', quantidade: 2, ofertaExtra: false }] })), catalog: empty, memory })
    expect(result.state.escolhidos).toEqual([])
  })

  it('no grupo de controle as jogadas ficam "não oferecidas"', async () => {
    const ctx = context({ perfil: { ...context().perfil, grupo: 'controle' } })
    const result = await runAgentTurn({ context: ctx, state: { ...EMPTY_STATE, apresentado: true }, incoming: text('oi') }, { brain: brainOf(decision({ jogadas: [{ jogada: 'recompra', situacao: 'aceita', detalhe: '' }] })), catalog, memory })
    expect(result.state.jogadas[0]).toMatchObject({ jogada: 'recompra', situacao: 'nao_oferecida', motivo: 'controle' })
  })

  it('mídia não suportada duas vezes seguidas passa ao vendedor', async () => {
    const video = [{ tipo: 'nao_suportada' as const, texto: null, arquivo: null }]
    const first = await runAgentTurn({ context: context(), state: { ...EMPTY_STATE, apresentado: true }, incoming: video }, { brain: brainOf(), catalog, memory })
    expect(first.passagem).toBeNull()
    const second = await runAgentTurn({ context: context(), state: first.state, incoming: video }, { brain: brainOf(), catalog, memory })
    expect(second.passagem?.motivo).toBe('midia_nao_suportada')
  })

  const batata: CatalogProduct = { id: 'b1', nome: 'Batata Frita', descricao: 'Com ou sem sal', categoria: 'Porções', familia: null, atributos: {} }
  const withBatata: CatalogPort = {
    search: vi.fn(async ({ termo }) => ({ produtos: termo && /batata/i.test(termo) ? [batata] : [], relaxado: false })),
    byIds: async (ids) => (ids.includes('b1') ? [batata] : []),
  }

  it('"Produto não encontrado" com produto compatível no catálogo: o modelo tenta de novo e não passa (regressão)', async () => {
    const brain = brainOf(decision({ mensagens: [], passagem: { motivo: 'produto_nao_encontrado', assunto: null } }), decision({ mensagens: ['Anotado: uma Batata Frita.'], produtosConsiderados: ['b1'], escolhidos: [{ productId: 'b1', quantidade: 1, ofertaExtra: false }] }))
    const result = await runAgentTurn({ context: context(), state: { ...EMPTY_STATE, apresentado: true }, incoming: text('só a batata') }, { brain, catalog: withBatata, memory })
    expect(brain.decide).toHaveBeenCalledTimes(2)
    const retry = (brain.decide as ReturnType<typeof vi.fn>).mock.calls[1]![0] as BrainRequest
    expect(retry.dica).toContain('Batata Frita')
    expect(result.passagem).toBeNull()
    expect(result.state.escolhidos).toEqual([{ productId: 'b1', nome: 'Batata Frita', quantidade: 1, ofertaExtra: false }])
    expect(result.trace.ferramentas.map((record) => record.ferramenta)).toContain('conferencia_do_crm')
  })

  it('"Produto não encontrado" sem nada compatível: passa ao vendedor', async () => {
    const brain = brainOf(decision({ mensagens: [], passagem: { motivo: 'produto_nao_encontrado', assunto: null } }))
    const result = await runAgentTurn({ context: context(), state: { ...EMPTY_STATE, apresentado: true }, incoming: text('tem sorvete de pistache?') }, { brain, catalog: withBatata, memory })
    expect(brain.decide).toHaveBeenCalledTimes(1)
    expect(result.passagem?.motivo).toBe('produto_nao_encontrado')
  })

  it('sessão persistente: produtos já apresentados vão ao modelo e as ferramentas usadas ficam no estado', async () => {
    const decide = vi.fn(async (request: BrainRequest) => {
      request.onTool({ ferramenta: 'buscar_produtos', entrada: '"batata"', resultado: 'Batata Frita (id b1)', em: '2026-10-17T10:00:00Z' })
      return { ok: true as const, decision: decision({ mensagens: ['Temos a Batata Frita.'] }) }
    })
    const state = { ...EMPTY_STATE, apresentado: true, considerados: ['b1'], ferramentas: [{ ferramenta: 'interpretar_mensagem', entrada: '"batata"', resultado: 'Batata Frita (id b1)', em: '2026-10-17T09:59:00Z' }] }
    const result = await runAgentTurn({ context: context(), state, incoming: text('tem batata?') }, { brain: { decide }, catalog: withBatata, memory })
    expect(decide.mock.calls[0]![0].apresentados).toEqual([batata])
    expect(result.state.ferramentas.map((record) => record.ferramenta)).toEqual(['interpretar_mensagem', 'buscar_produtos'])
    const prompt = buildTurnPrompt(context(), result.state, text('só a batata'), { apresentados: [batata] })
    expect(prompt).toContain('Batata Frita (id b1)')
    expect(prompt).toContain('buscar_produtos("batata")')
  })
})

describe('o que vai ao serviço de IA (lista positiva)', () => {
  const attr = (chave: string, rotulo: string, interno = false): CustomFieldDto => ({
    id: chave, entidade: 'produtos', chave, rotulo, descricao: '', tipo: 'texto', opcoes: [], preenchidoPor: 'usuarios', colunaFonte: null, permissao: null,
    apresentacao: { destaque: false, tom: 'neutro', tempoDecorrido: false }, obrigatorio: false, interno, grupo: '', ordem: 0, usos: { lista: false, filtro: false }, arquivado: false,
  })

  it('o produto vai sem preço, imagem nem atributo interno', () => {
    // A lista recebida já vem sem internos (publicProductAttributes); o produto não leva preço.
    const product = toCatalogProduct({ _id: 'p1', nome: 'Pneu X', descricao: 'Rodoviário', categoria: 'Pneus', campos: { medida: '295/80', custo: '900' } }, [attr('medida', 'Medida')], null)
    expect(product).toEqual({ id: 'p1', nome: 'Pneu X', descricao: 'Rodoviário', categoria: 'Pneus', familia: null, atributos: { Medida: '295/80' } })
    expect(JSON.stringify(product)).not.toContain('900')
  })

  it('o prompt não leva preço, crédito nem valores de compra', () => {
    const ctx = context({ perfil: { ...context().perfil, maisComprados: [{ descricao: 'Pneu X', produtoId: 'p1', familia: 'Linha A', atributos: {}, ultima: 'março de 2026' }], frota: [{ segmento: 'Cavalo', quantidade: 'poucos' }] } })
    const prompt = `${buildInstructions(ctx)}\n${buildTurnPrompt(ctx, EMPTY_STATE, text('oi'))}`
    expect(prompt).not.toMatch(/R\$|preço de|crédito disponível|limite de crédito/i)
    expect(prompt).toContain('NUNCA cite')
    expect(prompt).toContain('Pneu X')
  })

  it('contato não identificado não recebe histórico', () => {
    const ctx = context({ contato: { nome: 'Fulano', primeiroNome: 'Fulano', identificado: false, cargo: null }, perfil: { ...context().perfil, maisComprados: [{ descricao: 'Pneu Y', produtoId: null, familia: null, atributos: {}, ultima: null }] } })
    expect(buildTurnPrompt(ctx, EMPTY_STATE, text('oi'))).not.toContain('Pneu Y')
  })

  it('filtra o catálogo por atributo e por texto', () => {
    const products = [
      { id: '1', nome: 'Pneu A', descricao: '', categoria: '', familia: 'Linha A', atributos: { Medida: '295/80' } },
      { id: '2', nome: 'Pneu B', descricao: '', categoria: '', familia: 'Linha B', atributos: { Medida: '275/80' } },
    ]
    expect(filterCatalog(products, { atributos: { Medida: '295/80' } }).map((p) => p.id)).toEqual(['1'])
    expect(filterCatalog(products, { familia: 'linha b' }).map((p) => p.id)).toEqual(['2'])
    expect(filterCatalog(products, { termo: 'pneu' }).length).toBe(2)
  })

  it('primeira resposta: o prompt avisa que a apresentação já foi enviada', () => {
    expect(buildTurnPrompt(context(), EMPTY_STATE, text('oi'))).toContain('NÃO cumprimente')
    expect(buildTurnPrompt(context(), { ...EMPTY_STATE, apresentado: true }, text('oi'))).not.toContain('NÃO cumprimente')
  })
})

describe('gatilhos de passagem desligados na empresa', () => {
  const started = { ...EMPTY_STATE, apresentado: true }
  const off = (...reasons: Array<keyof typeof DEFAULT_SALES_AGENT_CONFIG.assuntos.gatilhos>) => {
    const base = context()
    return context({ config: { ...base.config, assuntos: { ...base.config.assuntos, gatilhos: { ...base.config.assuntos.gatilhos, ...Object.fromEntries(reasons.map((reason) => [reason, false])) } } } })
  }

  const commerceOf = (): CommercePort => ({
    prices: vi.fn(async (ids: readonly string[]) => ids.map((id) => ({ productId: id, nome: `Produto ${id}`, preco: 1500, precoCheio: 1800, oferta: 'Semana', condicoes: [{ rotulo: '3x', parcelas: 3, parcela: 600, total: 1800 }] }))),
    previewQuote: vi.fn(async (itens: ReadonlyArray<{ productId: string; quantidade: number }>) => {
      const rows = itens.map((item) => ({ productId: item.productId, nome: `Produto ${item.productId}`, quantidade: item.quantidade, precoUnitario: 1500, precoTabela: 1800, subtotal: 1500 * item.quantidade, oferta: 'Semana' }))
      return { ok: true as const, itens: rows, total: rows.reduce((sum, row) => sum + row.subtotal, 0), economia: 300 * itens.length }
    }),
  })
  /** Cérebro falso que usa as portas do turno (como as ferramentas do modelo). */
  const brainUsing = (...steps: Array<(request: BrainRequest) => Promise<BrainDecision>>): AgentBrain => {
    const queue = [...steps]
    return { decide: vi.fn(async (request: BrainRequest) => ({ ok: true as const, decision: await queue.shift()!(request) })) }
  }

  it('"quanto custa?" com "Pedido de preço" desligado: o agente consulta o preço e o informa, sem passar', async () => {
    const brain = brainUsing(async (request) => {
      await request.commerce!.prices(['p1'])
      return decision({ mensagens: ['A Meteor sai por R$ 1.500,00 à vista ou 3x de R$ 600,00.'] })
    })
    const result = await runAgentTurn({ context: off('pedido_preco'), state: started, incoming: text('Quanto custa?') }, { brain, catalog, memory, commerce: commerceOf() })
    expect(result.passagem).toBeNull()
    expect(result.mensagens).toEqual(['A Meteor sai por R$ 1.500,00 à vista ou 3x de R$ 600,00.'])
    expect(result.state.precos).toEqual(expect.arrayContaining([1500, 1800, 600]))
  })

  it('valor que não veio da consulta: nova tentativa; se insistir, a mensagem com ele não sai', async () => {
    const guess = async () => decision({ mensagens: ['Ela custa uns R$ 25.000.'] })
    const brain = brainUsing(guess, guess)
    const result = await runAgentTurn({ context: off('pedido_preco'), state: started, incoming: text('Quanto custa?') }, { brain, catalog, memory, commerce: commerceOf() })
    const calls = (brain.decide as ReturnType<typeof vi.fn>).mock.calls
    expect(calls[1]![0].dica).toContain('consultar_precos')
    expect(result.passagem).toBeNull()
    expect(result.mensagens).toEqual([UNCONFIRMED_PRICE_REPLY])
  })

  it('com "Pedido de preço" ligado, as ferramentas de preço e cotação nem chegam ao modelo', async () => {
    const brain = brainUsing(async (request) => {
      expect(request.commerce).toBeNull()
      return decision()
    })
    await runAgentTurn({ context: context(), state: started, incoming: text('oi') }, { brain, catalog, memory, commerce: commerceOf() })
    expect(brain.decide).toHaveBeenCalled()
  })

  it('sem "Pedido de cotação", preço e compra também não passam ("cotação, quanto custa?")', async () => {
    const result = await runAgentTurn({ context: off('pedido_cotacao'), state: started, incoming: text('me faz uma cotação, quanto custa? quero comprar') }, { brain: brainOf(decision()), catalog, memory })
    expect(result.passagem).toBeNull()
  })

  it('cotação pedida pelo agente volta para envio depois da resposta e conta no atendimento', async () => {
    const brain = brainUsing(async (request) => {
      const preview = await request.commerce!.previewQuote([{ productId: 'p1', quantidade: 2 }])
      if (preview.ok) request.onQuote({ itens: preview.itens, total: preview.total, economia: preview.economia })
      return decision({ mensagens: ['Pronto! A cotação de R$ 3.000,00 chega em seguida.'] })
    })
    const result = await runAgentTurn({ context: off('pedido_cotacao'), state: started, incoming: text('pode mandar a cotação de 2') }, { brain, catalog, memory, commerce: commerceOf() })
    expect(result.passagem).toBeNull()
    expect(result.mensagens).toEqual(['Pronto! A cotação de R$ 3.000,00 chega em seguida.'])
    expect(result.cotacao).toMatchObject({ total: 3000, itens: [{ productId: 'p1', quantidade: 2 }] })
    expect(result.state.cotacoes).toHaveLength(1)
  })

  it('a mesma cotação não sai duas vezes no atendimento e o limite é de 3', async () => {
    const commerce = commerceOf()
    let motivo = ''
    const brain = brainUsing(async (request) => {
      const preview = await request.commerce!.previewQuote([{ productId: 'p1', quantidade: 2 }])
      if (!preview.ok) motivo = preview.motivo
      return decision({ mensagens: ['Certo.'] })
    })
    const state = { ...started, cotacoes: ['p1:2'] }
    const again = await runAgentTurn({ context: off('pedido_cotacao'), state, incoming: text('manda de novo') }, { brain, catalog, memory, commerce })
    expect(motivo).toContain('já foi enviada')
    expect(again.cotacao).toBeNull()
    const full = await runAgentTurn({ context: off('pedido_cotacao'), state: { ...started, cotacoes: ['a:1', 'b:1', 'c:1'] }, incoming: text('outra') }, { brain: brainUsing(async (request) => {
      const preview = await request.commerce!.previewQuote([{ productId: 'p1', quantidade: 2 }])
      if (!preview.ok) motivo = preview.motivo
      return decision({ mensagens: ['Certo.'] })
    }), catalog, memory, commerce })
    expect(motivo).toContain('Limite de 3')
    expect(full.cotacao).toBeNull()
    expect(commerce.previewQuote).not.toHaveBeenCalled()
  })

  it('na passagem a cotação pedida não sai (quem monta é a passagem)', async () => {
    const brain = brainUsing(async (request) => {
      const preview = await request.commerce!.previewQuote([{ productId: 'p1', quantidade: 1 }])
      if (preview.ok) request.onQuote({ itens: preview.itens, total: preview.total, economia: preview.economia })
      return decision({ mensagens: [], passagem: { motivo: 'assunto_proibido', assunto: 'Garantia' } })
    })
    const result = await runAgentTurn({ context: off('pedido_cotacao'), state: started, incoming: text('e a garantia?') }, { brain, catalog, memory, commerce: commerceOf() })
    expect(result.passagem?.motivo).toBe('assunto_proibido')
    expect(result.cotacao).toBeNull()
  })

  it('ferramentas do modelo seguem os gatilhos: preço sem "Pedido de preço"; cotação sem "Pedido de cotação" e com cliente', () => {
    const request = (ctx: AgentContext) => ({ context: ctx, commerce: commerceOf(), onTool: vi.fn(), onQuote: vi.fn() }) as unknown as BrainRequest
    expect(Object.keys(commerceToolsFor(request(context())))).toEqual([])
    expect(Object.keys(commerceToolsFor(request(off('pedido_preco'))))).toEqual(['consultar_precos'])
    expect(Object.keys(commerceToolsFor(request(off('pedido_cotacao'))))).toEqual(['consultar_precos', 'enviar_cotacao'])
    expect(Object.keys(commerceToolsFor(request({ ...off('pedido_cotacao'), cotacaoIndisponivel: 'o contato não está vinculado a um cliente' })))).toEqual(['consultar_precos'])
  })

  it('"Não entendeu" desligado: segue pedindo para explicar, sem passar', async () => {
    const state = { ...started, contadores: { ...EMPTY_STATE.contadores, naoEntendeu: 4 } }
    const result = await runAgentTurn({ context: off('nao_entendeu'), state, incoming: text('asdf') }, { brain: brainOf(decision({ mensagens: [], entendeu: false })), catalog, memory })
    expect(result.passagem).toBeNull()
    expect(result.mensagens).toEqual(['Desculpe, não entendi. Pode me explicar de outro jeito?'])
  })

  it('modelo quer passar por gatilho desligado: nova tentativa com a dica e a conversa continua', async () => {
    const brain = brainOf(decision({ mensagens: [], passagem: { motivo: 'pediu_pessoa', assunto: null } }), decision({ mensagens: ['Posso te ajudar por aqui mesmo. O que você precisa?'] }))
    const result = await runAgentTurn({ context: off('pediu_pessoa'), state: started, incoming: text('quero falar com uma pessoa') }, { brain, catalog, memory })
    expect(result.passagem).toBeNull()
    expect(result.mensagens).toEqual(['Posso te ajudar por aqui mesmo. O que você precisa?'])
    const calls = (brain.decide as ReturnType<typeof vi.fn>).mock.calls
    expect(calls[1]![0].dica).toContain('A empresa desligou a passagem por "Pediu uma pessoa"')
  })

  it('se o modelo insistir no gatilho desligado, a passagem é descartada', async () => {
    const insist = decision({ mensagens: ['Entendo.'], passagem: { motivo: 'quer_comprar', assunto: null } })
    const result = await runAgentTurn({ context: off('quer_comprar'), state: started, incoming: text('vou pensar') }, { brain: brainOf(insist, insist), catalog, memory })
    expect(result.passagem).toBeNull()
    expect(result.mensagens).toEqual(['Entendo.'])
  })

  it('o prompt tira os gatilhos e a regra de preço desligados', () => {
    const on = buildInstructions(context())
    expect(on).toContain('O cliente pede cotação, proposta ou orçamento → pedido_cotacao')
    expect(on).toContain('Não revelar preço nem condição comercial.')
    const prompt = buildInstructions(off('pedido_cotacao', 'pedido_preco'))
    expect(prompt).not.toContain('→ pedido_cotacao')
    expect(prompt).not.toContain('pedido_preco (Pedido de preço)')
    expect(prompt).not.toContain('Não revelar preço nem condição comercial.')
    expect(prompt).toContain('Gatilhos desligados pela empresa')
    expect(prompt).toContain('Não revelar custo, valores de compra, crédito nem dado interno.')
    expect(prompt).toContain('use enviar_cotacao')
    expect(prompt).toContain('consultar_precos')
    expect(prompt).not.toContain('sem prometer nada')
  })

  it('cotação indisponível no atendimento: o prompt diz o motivo e manda só informar os preços', () => {
    const prompt = buildInstructions({ ...off('pedido_cotacao'), cotacaoIndisponivel: 'o contato não está vinculado a um cliente' })
    expect(prompt).toContain('não é possível enviar neste atendimento (o contato não está vinculado a um cliente)')
    expect(prompt).not.toContain('use enviar_cotacao')
  })
})

describe('runAgentTurn com o JEV (pontos fixos, três faixas)', () => {
  const started = { ...EMPTY_STATE, apresentado: true }
  /** Porta falsa: todas as perguntas com o mesmo valor, sobrescrevendo algumas. */
  const jevOf = (base: number, patch: Record<string, number> = {}): DecisionPort => ({
    decideTurn: vi.fn(async ({ context: ctx }): Promise<DecisionResult> => {
      const answers = Object.fromEntries(Object.keys(buildJevTurnQuestions(ctx)).map((id) => [id, { type: 'noul' as const, noul: patch[id] ?? base }]))
      return { ok: true, verdict: parseJevTurnAnswers(answers, ctx, 'jev-1.13.0') }
    }),
  })
  const failing = (error: string): DecisionPort => ({ decideTurn: vi.fn(async () => ({ ok: false as const, error })) })

  it('"sim" seguro do JEV passa a conversa mesmo com o modelo continuando, e vai ao rastro com a versão', async () => {
    const result = await runAgentTurn({ context: context(), state: started, incoming: text('tem alguém aí de verdade?') }, { brain: brainOf(decision({ mensagens: ['Sou eu!'] })), catalog, memory, jev: jevOf(0.05, { pede_pessoa: 0.92 }) })
    expect(result.passagem).toEqual({ motivo: 'pediu_pessoa', assunto: null })
    expect(result.mensagens).toEqual([])
    expect(result.trace.ferramentas.find((record) => record.ferramenta === JEV_TURN_RECORD)?.resultado).toContain('jev-1.13.0')
    expect(result.trace.jev).toMatchObject({ modelo: 'jev-1.13.0', aplicado: 'Passou por Pediu uma pessoa', falha: null })
  })

  it('"não" seguro desfaz a passagem do modelo: nova tentativa com a dica e a resposta é enviada', async () => {
    const brain = brainOf(decision({ mensagens: [], passagem: { motivo: 'quer_comprar', assunto: null } }), decision({ mensagens: ['Qual é a medida do pneu?'] }))
    const result = await runAgentTurn({ context: context(), state: started, incoming: text('quero ver pneu') }, { brain, catalog, memory, jev: jevOf(0.05) })
    expect(result.passagem).toBeNull()
    expect(result.mensagens).toEqual(['Qual é a medida do pneu?'])
    const calls = (brain.decide as ReturnType<typeof vi.fn>).mock.calls
    expect(calls).toHaveLength(2)
    expect(calls[1]![0].dica).toContain('O JEV decidiu que o atendimento CONTINUA')
    expect(result.trace.jev?.aplicado).toContain('desfeita')
  })

  it('a nova tentativa preserva a passagem decidida pelo código', async () => {
    const brain = brainOf(decision({ mensagens: [], passagem: { motivo: 'quer_comprar', assunto: null } }), decision({ mensagens: [], passagem: { motivo: 'produto_nao_encontrado', assunto: null } }))
    const result = await runAgentTurn({ context: context(), state: started, incoming: text('quero ver pneu') }, { brain, catalog, memory, jev: jevOf(0.05) })
    expect(result.passagem).toEqual({ motivo: 'produto_nao_encontrado', assunto: null })
  })

  it('motivo incerto no JEV: vale a passagem do modelo', async () => {
    const result = await runAgentTurn({ context: context(), state: started, incoming: text('e aí, como fica?') }, { brain: brainOf(decision({ mensagens: [], passagem: { motivo: 'quer_comprar', assunto: null } })), catalog, memory, jev: jevOf(0.05, { quer_comprar: 0.5 }) })
    expect(result.passagem).toEqual({ motivo: 'quer_comprar', assunto: null })
    expect(result.trace.jev?.aplicado).toContain('Incerto: valeu o modelo')
  })

  it('insatisfeito "sim" seguro passa mesmo com o modelo dizendo que não', async () => {
    const result = await runAgentTurn({ context: context(), state: started, incoming: text('que atendimento horrível') }, { brain: brainOf(decision({ insatisfeito: false })), catalog, memory, jev: jevOf(0.05, { insatisfeito: 0.9 }) })
    expect(result.passagem?.motivo).toBe('cliente_insatisfeito')
  })

  it('as regras fixas do CRM prevalecem sobre o "não" do JEV', async () => {
    const price = await runAgentTurn({ context: context(), state: started, incoming: text('Quanto custa?') }, { brain: brainOf(decision({ mensagens: ['Vou ver'] })), catalog, memory, jev: jevOf(0.05) })
    expect(price.passagem).toEqual({ motivo: 'pedido_preco', assunto: null })
    const money = await runAgentTurn({ context: context(), state: started, incoming: text('E esse aí?') }, { brain: brainOf(decision({ mensagens: ['Esse sai por R$ 1.500'] })), catalog, memory, jev: jevOf(0.05) })
    expect(money.passagem?.motivo).toBe('pedido_preco')
  })

  it('JEV indisponível: vale a decisão do modelo e o rastro registra a falha', async () => {
    const result = await runAgentTurn({ context: context(), state: started, incoming: text('quero ver pneu') }, { brain: brainOf(decision({ mensagens: ['Qual a medida?'] })), catalog, memory, jev: failing('O JEV está no limite de requisições') })
    expect(result.passagem).toBeNull()
    expect(result.mensagens).toEqual(['Qual a medida?'])
    expect(result.trace.jev).toMatchObject({ falha: 'O JEV está no limite de requisições', aplicado: 'JEV indisponível: valeu o modelo' })
  })

  it('porta que lança não derruba o turno', async () => {
    const jev: DecisionPort = { decideTurn: vi.fn(async () => { throw new Error('boom') }) }
    const result = await runAgentTurn({ context: context(), state: started, incoming: text('oi') }, { brain: brainOf(decision({ mensagens: ['Oi!'] })), catalog, memory, jev })
    expect(result.mensagens).toEqual(['Oi!'])
  })

  it('o JEV recebe a conversa, não o catálogo apresentado', async () => {
    const jev = jevOf(0.05)
    await runAgentTurn({ context: context(), state: { ...started, considerados: ['p1'] }, incoming: text('oi') }, { brain: brainOf(decision({ mensagens: ['Oi!'] })), catalog, memory, jev })
    expect(Object.keys((jev.decideTurn as ReturnType<typeof vi.fn>).mock.calls[0]![0])).toEqual(['context', 'state', 'incoming'])
  })

  it('sem o JEV o comportamento é o de sempre (regressão)', async () => {
    const result = await runAgentTurn({ context: context(), state: started, incoming: text('quero ver pneu') }, { brain: brainOf(decision({ mensagens: [], passagem: { motivo: 'quer_comprar', assunto: null } })), catalog, memory })
    expect(result.passagem).toEqual({ motivo: 'quer_comprar', assunto: null })
    expect(result.trace.jev ?? null).toBeNull()
  })
})

describe('memórias do Engramind no prompt (ZC-2)', () => {
  const permanentes = '<memories>\n#m_000001: Nunca prometa prazo de entrega.\n</memories>'
  const contato = '<memories>\n#m_000002: Prefere pneus Michelin.\n</memories>'

  it('instruções permanentes (global + empresa) entram sem alteração no prompt de sistema', () => {
    const instructions = buildInstructions(context({ memorias: { permanentes, contato } }))
    expect(instructions).toContain(`## Memórias e instruções permanentes\n${permanentes}`)
    expect(instructions).not.toContain('Prefere pneus Michelin.')
    expect(instructions).toContain('use o id da memória')
  })

  it('memórias do contato entram no prompt do turno com os ids; vazias, a seção some', () => {
    const turn = buildTurnPrompt(context({ memorias: { permanentes, contato } }), EMPTY_STATE, text('oi'))
    expect(turn).toContain(`## Memórias do contato\n${contato}`)
    expect(turn).not.toContain('Nunca prometa prazo')
    expect(buildTurnPrompt(context(), EMPTY_STATE, text('oi'))).not.toContain('## Memórias do contato')
  })

  it('o simulador formata as memórias em memória no mesmo formato de linha', () => {
    expect(formatSimulatedContactBlock([{ id: 'sim-1', texto: 'Usa Hilux\n2020' }, { id: 'sim-2', texto: '  ' }])).toBe('#sim-1: Usa Hilux 2020')
  })
})
