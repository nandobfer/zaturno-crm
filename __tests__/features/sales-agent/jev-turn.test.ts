import { describe, expect, it } from 'vitest'
import type { JevAnswer } from '@/lib/ai/jev-decisions'
import type { AgentContext, BrainDecision, JevTurnVerdict } from '@/features/sales-agent/engine/types'
import { DEFAULT_SALES_AGENT_CONFIG } from '@/features/sales-agent/schemas'
import { applyJevVerdict, buildJevTurnQuestions, buildJevTurnState, describeAppliedVerdict, hasJudgeableText, JEV_HISTORY_LIMIT, parseJevTurnAnswers } from '@/features/sales-agent/utils/jev-turn'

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

const topics = (insatisfeito = true) => ({ ...DEFAULT_SALES_AGENT_CONFIG.assuntos, insatisfeito, proibidos: [{ id: 't1', nome: 'Política', descricao: 'eleições e governo' }] })

const context = (patch: Partial<AgentContext> = {}): AgentContext => ({
  empresa: { nome: 'Acme' },
  config: { ...DEFAULT_SALES_AGENT_CONFIG, assuntos: topics() },
  instrucoesBase: 'Base',
  maxMessageLength: 700,
  memorias: { globais: [], empresa: [], contato: [] },
  fichas: [],
  atributos: [],
  familiaRotulo: null,
  contato: { nome: 'João Silva', primeiroNome: 'João', identificado: true, cargo: null },
  cliente: null,
  lead: null,
  campanha: null,
  perfil: { segmento: 'recorrente', grupo: 'jogadas', indisponivel: false, ultimaCompra: null, maisComprados: [], compras: [], frota: [{ segmento: 'Carreta', quantidade: 12 }] },
  historico: [],
  ...patch,
})

const text = (texto: string) => [{ tipo: 'texto' as const, texto, arquivo: null }]
const noul = (value: number): JevAnswer => ({ type: 'noul', noul: value })

/** Todas as perguntas com o mesmo valor, sobrescrevendo algumas. */
const answers = (base: number, patch: Record<string, number> = {}, ctx = context()): Record<string, JevAnswer> =>
  Object.fromEntries(Object.keys(buildJevTurnQuestions(ctx)).map((id) => [id, noul(patch[id] ?? base)]))

const verdictOf = (base: number, patch: Record<string, number> = {}, ctx = context()): JevTurnVerdict => parseJevTurnAnswers(answers(base, patch, ctx), ctx, 'jev-1.13.0')

describe('estado enviado ao JEV', () => {
  it('só a conversa em texto: últimas 10 falas sem "sistema", a última do agente e as novas mensagens', () => {
    const historico = [
      ...Array.from({ length: 12 }, (_, index) => ({ autor: (index % 2 ? 'agente' : 'cliente') as 'agente' | 'cliente', texto: `fala ${index}`, em: 'x' })),
      { autor: 'sistema' as const, texto: 'Conversa transferida', em: 'x' },
    ]
    const state = buildJevTurnState({ context: context({ historico }), incoming: [...text(' quanto custa? '), { tipo: 'foto', texto: null, arquivo: null }] })
    expect(state.conversa.historico_recente).toHaveLength(JEV_HISTORY_LIMIT)
    expect(state.conversa.historico_recente.at(-1)).toEqual({ autor: 'agente', texto: 'fala 11' })
    expect(state.conversa.historico_recente.some((line) => line.texto === 'Conversa transferida')).toBe(false)
    expect(state.conversa.ultima_mensagem_agente).toBe('fala 11')
    expect(state.conversa.novas_mensagens).toEqual(['quanto custa?'])
    const json = JSON.stringify(state)
    expect(json).not.toContain('Carreta')
    expect(json).not.toContain('Acme')
  })

  it('sem fala do agente, a última mensagem é a da campanha de origem', () => {
    const state = buildJevTurnState({ context: context({ campanha: { nome: 'Pneus', mensagem: 'Temos pneus em oferta!' } }), incoming: text('pode mandar 20') })
    expect(state.conversa.ultima_mensagem_agente).toBe('Temos pneus em oferta!')
  })

  it('só julga quando há texto do cliente', () => {
    expect(hasJudgeableText({ incoming: [{ tipo: 'audio', texto: null, arquivo: null }] })).toBe(false)
    expect(hasJudgeableText({ incoming: text('oi') })).toBe(true)
  })
})

describe('perguntas ao JEV', () => {
  it('uma pergunta sim/não por motivo e por assunto proibido; sem produto não encontrado', () => {
    const questions = buildJevTurnQuestions(context())
    expect(Object.keys(questions)).toEqual(['pede_cotacao', 'quer_comprar', 'pede_preco', 'pede_pessoa', 'assunto_proibido_1', 'insatisfeito', 'fora_do_escopo'])
    expect(Object.values(questions).every((question) => question.type === 'noul')).toBe(true)
  })

  it('gatilho desligado na empresa não vai ao JEV e não deixa a passagem indeterminada', () => {
    const assuntos = { ...topics(), gatilhos: { ...DEFAULT_SALES_AGENT_CONFIG.assuntos.gatilhos, pediu_pessoa: false, pedido_preco: false } }
    const ctx = context({ config: { ...DEFAULT_SALES_AGENT_CONFIG, assuntos } })
    const questions = buildJevTurnQuestions(ctx)
    expect(Object.keys(questions)).toEqual(['pede_cotacao', 'quer_comprar', 'assunto_proibido_1', 'insatisfeito', 'fora_do_escopo'])
    const answers = Object.fromEntries(Object.keys(questions).map((id) => [id, { type: 'noul' as const, noul: 0.05 }]))
    expect(parseJevTurnAnswers(answers, ctx).passagem).toBe('continuar')
  })

  it('insatisfeito só é perguntado com a opção ligada', () => {
    expect(buildJevTurnQuestions(context({ config: { ...DEFAULT_SALES_AGENT_CONFIG, assuntos: topics(false) } }))).not.toHaveProperty('insatisfeito')
  })

  it('instruções em inglês apontando os campos do estado, critérios estruturados com exemplos em pt-BR', () => {
    const questions = buildJevTurnQuestions(context())
    const price = questions.pede_preco!
    expect(price.instructions).toContain('`conversa.novas_mensagens`')
    expect(price.instructions).toMatch(/^In /)
    expect(price.type === 'noul' && price.criteria?.true).toMatchObject({ what: expect.any(String), examples: expect.arrayContaining(['quanto custa?']) })
    expect(price.type === 'noul' && price.criteria?.false).toMatchObject({ not_for: expect.any(String) })
    expect(questions.assunto_proibido_1?.instructions).toMatchObject({ forbidden_topic: { name: 'Política', description: 'eleições e governo' } })
  })
})

describe('três faixas', () => {
  it('0,70 é sim, 0,30 é não, entre eles é incerto', () => {
    const verdict = verdictOf(0.3, { pede_preco: 0.7, pede_pessoa: 0.69, fora_do_escopo: 0.31 })
    const band = (id: string) => verdict.respostas.find((item) => item.id === id)?.faixa
    expect(band('pede_preco')).toBe('sim')
    expect(band('pede_cotacao')).toBe('nao')
    expect(band('pede_pessoa')).toBe('incerto')
    expect(band('fora_do_escopo')).toBe('incerto')
    expect(verdict.foraDoEscopo).toBeNull()
    expect(verdict.insatisfeito).toBe(false)
  })

  it('precedência: cotação antes de preço; pessoa antes de assunto proibido', () => {
    expect(verdictOf(0.1, { pede_preco: 0.9, pede_cotacao: 0.8 }).passagem).toEqual({ motivo: 'pedido_cotacao', assunto: null })
    expect(verdictOf(0.1, { assunto_proibido_1: 0.95, pede_pessoa: 0.75 }).passagem).toEqual({ motivo: 'pediu_pessoa', assunto: null })
    expect(verdictOf(0.1, { assunto_proibido_1: 0.95 }).passagem).toEqual({ motivo: 'assunto_proibido', assunto: 'Política' })
  })

  it('todos os motivos "não" é continuar; algum incerto sem "sim" é indeterminado', () => {
    expect(verdictOf(0.05).passagem).toBe('continuar')
    const unsure = verdictOf(0.05, { pede_preco: 0.5 })
    expect(unsure.passagem).toBe('indeterminado')
    expect(unsure.incertos).toEqual(['Pede preço'])
  })

  it('pergunta sem resposta conta como incerta (não vira "continuar")', () => {
    const ctx = context()
    const partial = answers(0.05, {}, ctx)
    delete partial.pede_cotacao
    expect(parseJevTurnAnswers(partial, ctx, null).passagem).toBe('indeterminado')
  })

  it('o resumo traz a versão do JEV e a faixa de cada pergunta', () => {
    const verdict = verdictOf(0.05, { pede_preco: 0.82 })
    expect(verdict.modelo).toBe('jev-1.13.0')
    expect(verdict.resumo).toMatch(/^jev-1\.13\.0 · /)
    expect(verdict.resumo).toContain('Pede preço 82% sim')
    expect(verdict.resumo).toContain('Pede cotação 5% não')
  })
})

describe('aplicação do veredito', () => {
  it('algum motivo "sim" passa a conversa mesmo com o modelo continuando', () => {
    const applied = applyJevVerdict(decision(), verdictOf(0.05, { pede_pessoa: 0.9 }))
    expect(applied.decision.passagem).toEqual({ motivo: 'pediu_pessoa', assunto: null })
    expect(describeAppliedVerdict(verdictOf(0.05, { pede_pessoa: 0.9 }))).toBe('Passou por Pediu uma pessoa')
  })

  it('todos "não" desfazem a passagem do modelo e pedem nova tentativa quando não há mensagens', () => {
    const applied = applyJevVerdict(decision({ mensagens: [], passagem: { motivo: 'quer_comprar', assunto: null } }), verdictOf(0.05))
    expect(applied.decision.passagem).toBeNull()
    expect(applied.desfeito).toBe('quer_comprar')
    expect(applied.retry).toBe(true)
  })

  it('o motivo do modelo "não" é desfeito mesmo com outra pergunta incerta', () => {
    const applied = applyJevVerdict(decision({ passagem: { motivo: 'pedido_preco', assunto: null } }), verdictOf(0.05, { pede_pessoa: 0.5 }))
    expect(applied.decision.passagem).toBeNull()
    expect(applied.retry).toBe(false)
  })

  it('motivo do modelo "incerto": a passagem do modelo fica', () => {
    const applied = applyJevVerdict(decision({ mensagens: [], passagem: { motivo: 'pedido_preco', assunto: null } }), verdictOf(0.05, { pede_preco: 0.55 }))
    expect(applied.decision.passagem).toEqual({ motivo: 'pedido_preco', assunto: null })
    expect(applied.desfeito).toBeNull()
  })

  it('assunto proibido negado só desfaz a passagem pelo mesmo assunto', () => {
    const verdict = verdictOf(0.05)
    expect(applyJevVerdict(decision({ passagem: { motivo: 'assunto_proibido', assunto: 'política' } }), verdict).decision.passagem).toBeNull()
    expect(applyJevVerdict(decision({ passagem: { motivo: 'assunto_proibido', assunto: 'Futebol' } }), verdict).decision.passagem?.assunto).toBe('Futebol')
  })

  it('insatisfeito e fora do escopo: sim/não substituem o modelo; incerto mantém', () => {
    expect(applyJevVerdict(decision({ insatisfeito: false }), verdictOf(0.05, { insatisfeito: 0.9 })).decision.insatisfeito).toBe(true)
    const negated = applyJevVerdict(decision({ insatisfeito: true, mensagens: [], passagem: { motivo: 'cliente_insatisfeito', assunto: null } }), verdictOf(0.05))
    expect(negated.decision.insatisfeito).toBe(false)
    expect(negated.decision.passagem).toBeNull()
    expect(negated.retry).toBe(true)
    const unsure = applyJevVerdict(decision({ foraDoEscopo: true }), verdictOf(0.05, { fora_do_escopo: 0.5 }))
    expect(unsure.decision.foraDoEscopo).toBe(true)
  })

  it('passagens decididas pelo código não são desfeitas', () => {
    for (const motivo of ['nao_entendeu', 'produto_nao_encontrado', 'sem_avanco'] as const) {
      const applied = applyJevVerdict(decision({ mensagens: [], passagem: { motivo, assunto: null } }), verdictOf(0.05))
      expect(applied.decision.passagem?.motivo).toBe(motivo)
      expect(applied.retry).toBe(false)
    }
  })
})
