import { describe, expect, it } from 'vitest'
import {
  agentEligibility,
  canReturnToAgent,
  detectFixedTrigger,
  drawGroup,
  fixedRules,
  triggerEnabled,
  normalizeTriggers,
  agentSendsQuotes,
  agentTellsPrices,
  moneyValues,
  unconfirmedMoney,
  quoteItemsKey,
  handoffMessage,
  introduction,
  mentionsMoney,
  carryOverFrom,
  stripLeadingGreeting,
  missingMessage,
  missingToEnable,
  playOutcome,
  quoteItemsFrom,
  segmentOf,
  splitMessages,
  superiorFamilyError,
} from '@/features/sales-agent/utils/rules'
import { DEFAULT_SALES_AGENT_CONFIG } from '@/features/sales-agent/schemas'
import { DEFAULT_FUNNEL_BOARD, agentStages } from '@/features/funnel/board'
import { nextBusinessStart } from '@/features/conversations/utils/business-time'

const base = { agentOn: true, aiAvailable: true, responsavelId: null, optOut: false, leadStage: 'lead', agentStatus: null } as const

describe('agentEligibility', () => {
  it('atende lead em Prospecção ou Lead, sem responsável e sem opt-out', () => {
    expect(agentEligibility(base)).toEqual({ eligible: true })
    expect(agentEligibility({ ...base, leadStage: 'prospeccao' })).toEqual({ eligible: true })
  })

  it('não atende Venda quente, conversa com responsável, opt-out ou já passada', () => {
    expect(agentEligibility({ ...base, leadStage: 'venda_quente' })).toEqual({ eligible: false, reason: 'etapa' })
    expect(agentEligibility({ ...base, responsavelId: 'u1' })).toEqual({ eligible: false, reason: 'responsavel' })
    expect(agentEligibility({ ...base, optOut: true })).toEqual({ eligible: false, reason: 'opt_out' })
    expect(agentEligibility({ ...base, agentStatus: 'passada' })).toEqual({ eligible: false, reason: 'aguardando_vendedor' })
    expect(agentEligibility({ ...base, aiAvailable: false })).toEqual({ eligible: false, reason: 'ia_indisponivel' })
    expect(agentEligibility({ ...base, agentOn: false })).toEqual({ eligible: false, reason: 'desligado' })
  })

  it('com o quadro da empresa, atende só as colunas de entrada e resposta configuradas (ZC-29)', () => {
    const board = { ...DEFAULT_FUNNEL_BOARD, automacoes: { entrada: 'col-triagem', resposta: 'col-negociacao', primeiraCotacao: 'venda_quente' } }
    const stages = agentStages(board)
    expect(stages).toEqual(['col-triagem', 'col-negociacao'])
    expect(agentEligibility({ ...base, leadStage: 'col-negociacao', agentStages: stages })).toEqual({ eligible: true })
    expect(agentEligibility({ ...base, leadStage: 'lead', agentStages: stages })).toEqual({ eligible: false, reason: 'etapa' })
    // Resposta desligada: só a coluna de entrada.
    const onlyEntry = agentStages({ ...board, automacoes: { ...board.automacoes, resposta: null } })
    expect(agentEligibility({ ...base, leadStage: 'col-negociacao', agentStages: onlyEntry })).toEqual({ eligible: false, reason: 'etapa' })
    expect(canReturnToAgent({ agentOn: true, optOut: false, leadStage: 'col-triagem', agentStages: onlyEntry })).toBe(true)
  })

  it('devolver ao agente exige agente ligado e lead em Prospecção ou Lead', () => {
    expect(canReturnToAgent({ agentOn: true, leadStage: 'lead', optOut: false })).toBe(true)
    expect(canReturnToAgent({ agentOn: true, leadStage: 'venda_quente', optOut: false })).toBe(false)
    expect(canReturnToAgent({ agentOn: false, leadStage: 'lead', optOut: false })).toBe(false)
  })
})

describe('segmentOf e grupo de controle', () => {
  it('ordem: Prospect → Inativo → Em risco → Recorrente', () => {
    expect(segmentOf({ identified: false, purchaseStatus: 'ativo' })).toBe('prospect')
    expect(segmentOf({ identified: true, purchaseStatus: 'sem_compra' })).toBe('prospect')
    expect(segmentOf({ identified: true, purchaseStatus: 'inativo' })).toBe('inativo')
    expect(segmentOf({ identified: true, purchaseStatus: 'em_risco' })).toBe('em_risco')
    expect(segmentOf({ identified: true, purchaseStatus: 'ativo' })).toBe('recorrente')
  })

  it('Conta A = Importância alta (issue #87), antes de Inativo/Em risco/Recorrente; sem compra continua Prospect', () => {
    expect(segmentOf({ identified: true, purchaseStatus: 'em_risco', importancia: 'alta' })).toBe('conta_a')
    expect(segmentOf({ identified: true, purchaseStatus: 'ativo', importancia: 'alta' })).toBe('conta_a')
    expect(segmentOf({ identified: true, purchaseStatus: 'ativo', importancia: 'media' })).toBe('recorrente')
    expect(segmentOf({ identified: true, purchaseStatus: 'sem_compra', importancia: 'alta' })).toBe('prospect')
  })

  it('sorteia o controle pela porcentagem configurada', () => {
    expect(drawGroup(0, 0)).toBe('jogadas')
    expect(drawGroup(20, 0.1)).toBe('controle')
    expect(drawGroup(20, 0.5)).toBe('jogadas')
  })
})

describe('ligar o agente', () => {
  it('lista o que falta, com a mensagem pronta', () => {
    const missing = missingToEnable(DEFAULT_SALES_AGENT_CONFIG, { aiAvailable: true, activeProducts: 3 })
    expect(missing.map((item) => item.tab)).toEqual(['geral', 'qualificacao'])
    expect(missingMessage([{ tab: 'qualificacao', label: 'uma pergunta de qualificação' }])).toBe('Para ligar o agente, falta: uma pergunta de qualificação.')
  })

  it('sem pendências quando nome, pergunta, produto e IA estão prontos', () => {
    const config = { ...DEFAULT_SALES_AGENT_CONFIG, geral: { ...DEFAULT_SALES_AGENT_CONFIG.geral, nome: 'Ana' }, qualificacao: [{ id: 'q1', informacao: 'Medida', obrigatoria: true, atributo: null }] }
    expect(missingToEnable(config, { aiAvailable: true, activeProducts: 1 })).toEqual([])
    expect(missingToEnable(config, { aiAvailable: false, activeProducts: 0 }).map((item) => item.tab)).toEqual(['ia', 'produtos'])
  })
})

describe('fichas: família superior', () => {
  it('impede a própria família e o ciclo', () => {
    expect(superiorFamilyError('Premium', 'Premium', new Map())).toMatch(/ela mesma/)
    expect(superiorFamilyError('Linha A', 'Linha B', new Map([['Linha B', 'Linha A']]))).toBe('Linha A já é superior a Linha B. Escolha outra família.')
    expect(superiorFamilyError('Linha A', 'Linha B', new Map([['Linha B', 'Linha C']]))).toBeNull()
    expect(superiorFamilyError('Linha A', null, new Map())).toBeNull()
  })
})

describe('mensagens', () => {
  it('apresenta-se como assistente virtual com a saudação', () => {
    expect(introduction({ nome: 'Ana', apresentarComoAssistente: true, saudacao: '' }, 'João', 'Acme')).toBe('Olá, João! Aqui é Ana, assistente virtual da Acme. Como posso te ajudar?')
  })

  it('divide em até 3 mensagens no limite de caracteres', () => {
    const long = Array.from({ length: 30 }, (_, i) => `Frase número ${i} com algum conteúdo.`).join(' ')
    const parts = splitMessages(long, 200)
    expect(parts.length).toBe(3)
    expect(parts.every((part) => part.length <= 200)).toBe(true)
  })

  it('bloqueia valores em dinheiro e desconto', () => {
    expect(mentionsMoney('Sai por R$ 1.200,00')).toBe(true)
    expect(mentionsMoney('fica 500 reais')).toBe(true)
    expect(mentionsMoney('tem 10% de desconto')).toBe(true)
    expect(mentionsMoney('Temos 3 opções na medida 295/80')).toBe(false)
  })

  it('detecta os gatilhos fixos', () => {
    expect(detectFixedTrigger('Quanto custa?')).toBe('pedido_preco')
    expect(detectFixedTrigger('me manda uma cotação')).toBe('pedido_cotacao')
    expect(detectFixedTrigger('pode mandar 20')).toBe('quer_comprar')
    expect(detectFixedTrigger('quero falar com uma pessoa')).toBe('pediu_pessoa')
    expect(detectFixedTrigger('qual a medida do caminhão?')).toBeNull()
  })

  it('gatilho desligado não é detectado; o próximo ligado na precedência vale', () => {
    const onlyOn = (...off: string[]) => (reason: string) => !off.includes(reason)
    expect(detectFixedTrigger('me manda uma cotação', onlyOn('pedido_cotacao'))).toBeNull()
    expect(detectFixedTrigger('me faz uma cotação, quanto custa?', onlyOn('pedido_cotacao'))).toBe('pedido_preco')
    expect(detectFixedTrigger('quero falar com uma pessoa', onlyOn('pediu_pessoa'))).toBeNull()
  })

  it('gatilhos ligados por padrão; motivos fora dos gatilhos configuráveis valem sempre', () => {
    const assuntos = { gatilhos: { ...DEFAULT_SALES_AGENT_CONFIG.assuntos.gatilhos, pedido_preco: false } }
    expect(triggerEnabled(DEFAULT_SALES_AGENT_CONFIG.assuntos, 'nao_entendeu')).toBe(true)
    expect(triggerEnabled(assuntos, 'pedido_preco')).toBe(false)
    expect(triggerEnabled(assuntos, 'assunto_proibido')).toBe(true)
    expect(triggerEnabled(assuntos, 'pedido_volume')).toBe(true)
  })

  it('sem "Pedido de cotação", preço e compra valem desligados (o agente envia a cotação)', () => {
    const gatilhos = { ...DEFAULT_SALES_AGENT_CONFIG.assuntos.gatilhos, pedido_cotacao: false }
    expect(normalizeTriggers(gatilhos)).toEqual({ pedido_cotacao: false, pedido_preco: false, quer_comprar: false, pediu_pessoa: true, nao_entendeu: true, consulta_estoque: true, pergunta_tecnica_sem_resposta: true })
    expect(triggerEnabled({ gatilhos }, 'pedido_preco')).toBe(false)
    expect(triggerEnabled({ gatilhos }, 'quer_comprar')).toBe(false)
    expect(agentSendsQuotes({ gatilhos })).toBe(true)
    expect(agentTellsPrices({ gatilhos })).toBe(true)
    expect(agentSendsQuotes(DEFAULT_SALES_AGENT_CONFIG.assuntos)).toBe(false)
    // Configuração antiga, sem o campo: tudo ligado.
    expect(normalizeTriggers(undefined)).toEqual(DEFAULT_SALES_AGENT_CONFIG.assuntos.gatilhos)
  })

  it('valores em reais do texto e os que não vieram da consulta de preço', () => {
    expect(moneyValues('Sai por R$ 24.990,00 ou 3x de R$ 8.330 — a Super por 35990 reais')).toEqual([24990, 8330, 35990])
    expect(moneyValues('R$249,90 e R$ 1.234,5')).toEqual([249.9, 1234.5])
    expect(moneyValues('motor de 350cc, 20% mais forte')).toEqual([])
    expect(unconfirmedMoney('R$ 24.990,00 à vista ou R$ 26.000 a prazo', [24990])).toEqual([26000])
  })

  it('chave da cotação não depende da ordem dos itens', () => {
    expect(quoteItemsKey([{ productId: 'b', quantidade: 1 }, { productId: 'a', quantidade: 2 }])).toBe(quoteItemsKey([{ productId: 'a', quantidade: 2 }, { productId: 'b', quantidade: 1 }]))
  })

  it('regras fixas sem a proibição de preço com "Pedido de preço" desligado', () => {
    expect(fixedRules(DEFAULT_SALES_AGENT_CONFIG.assuntos)).toContain('Não revelar preço nem condição comercial.')
    const rules = fixedRules({ gatilhos: { ...DEFAULT_SALES_AGENT_CONFIG.assuntos.gatilhos, pedido_preco: false } })
    expect(rules).not.toContain('Não revelar preço nem condição comercial.')
    expect(rules).toContain('Não revelar custo, valores de compra, crédito nem dado interno.')
  })

  it('passagem fora do expediente diz quando o vendedor continua', () => {
    // Sábado 15h (Brasília) → segunda 8h.
    const saturday = new Date('2026-10-17T18:00:00Z')
    expect(handoffMessage({ sellerFirstName: 'Carlos', now: saturday })).toBe('Vou passar seu atendimento para o vendedor Carlos. Ele continua com você na segunda a partir das 8h.')
    expect(nextBusinessStart(saturday).toISOString()).toBe('2026-10-19T11:00:00.000Z')
    // Bolsão em horário comercial.
    expect(handoffMessage({ sellerFirstName: null, now: new Date('2026-10-14T14:00:00Z') })).toBe('Vou passar seu atendimento para um de nossos vendedores, que continua com você em instantes.')
  })

  it('terça à noite → amanhã', () => {
    expect(handoffMessage({ sellerFirstName: null, now: new Date('2026-10-13T23:30:00Z') })).toContain('amanhã a partir das 8h')
  })
})

describe('jogadas e cotação', () => {
  it('só uma oferta extra por atendimento', () => {
    expect(playOutcome({ play: 'subir_familia', group: 'jogadas', extraOfferDone: false, requested: 'aceita' })).toEqual({ situacao: 'aceita', motivo: null })
    expect(playOutcome({ play: 'subir_familia', group: 'jogadas', extraOfferDone: true, requested: 'aceita' })).toEqual({ situacao: 'nao_oferecida', motivo: 'limite' })
    expect(playOutcome({ play: 'recompra', group: 'jogadas', extraOfferDone: true, requested: 'aceita' })).toEqual({ situacao: 'aceita', motivo: null })
  })

  it('no grupo de controle nenhuma jogada é oferecida', () => {
    expect(playOutcome({ play: 'recompra', group: 'controle', extraOfferDone: false, requested: 'aceita' })).toEqual({ situacao: 'nao_oferecida', motivo: 'controle' })
  })

  it('quantidade não informada entra como 1 a confirmar', () => {
    expect(quoteItemsFrom([{ productId: 'p1', quantidade: 24 }, { productId: 'p2', quantidade: null }])).toEqual([
      { productId: 'p1', quantidade: 24, aConfirmar: false },
      { productId: 'p2', quantidade: 1, aConfirmar: true },
    ])
  })
})

describe('uma saudação só na primeira resposta', () => {
  it('sessão persistente: o novo atendimento herda qualificação, produtos apresentados e ferramentas do anterior', () => {
    const previous = {
      apresentado: true,
      qualificacao: [{ perguntaId: 'q1', informacao: 'Produto', valor: 'batata', origem: 'texto', confirmada: true }],
      considerados: ['b1'],
      ferramentas: [{ ferramenta: 'buscar_produtos', entrada: '"batata"', resultado: 'Batata Frita (id b1)', em: '2026-10-17T10:00:00Z' }],
      escolhidos: [{ productId: 'b1' }],
    }
    const inherited = carryOverFrom(previous)
    expect(inherited).toEqual({ apresentado: true, qualificacao: previous.qualificacao, considerados: ['b1'], ferramentas: previous.ferramentas })
    expect(inherited).not.toHaveProperty('escolhidos')
    expect(carryOverFrom(null)).toEqual({ apresentado: false, qualificacao: [], considerados: [], ferramentas: [] })
  })

  it('tira o cumprimento do começo da mensagem do modelo', () => {
    expect(stripLeadingGreeting('Olá! Tudo bem? Para eu te ajudar, qual lanche você prefere?')).toBe('Para eu te ajudar, qual lanche você prefere?')
    expect(stripLeadingGreeting('Oi, João! temos batata, sim.')).toBe('Temos batata, sim.')
    expect(stripLeadingGreeting('Bom dia. Como posso ajudar?')).toBe('Como posso ajudar?')
    expect(stripLeadingGreeting('Olá! 😊 Qual a medida?')).toBe('Qual a medida?')
    expect(stripLeadingGreeting('Olá!')).toBe('')
    expect(stripLeadingGreeting('Olá, temos três opções')).toBe('Temos três opções')
  })

  it('não corta o que não é cumprimento', () => {
    expect(stripLeadingGreeting('Olanda tem filial?')).toBe('Olanda tem filial?')
    expect(stripLeadingGreeting('Oito unidades cabem no pedido.')).toBe('Oito unidades cabem no pedido.')
    expect(stripLeadingGreeting('Temos a Batata Frita. Olá para você também!')).toBe('Temos a Batata Frita. Olá para você também!')
  })

  it('a apresentação só tem o fecho padrão quando o agente não manda nada depois', () => {
    const geral = { nome: 'Mônika', apresentarComoAssistente: false, saudacao: '' }
    expect(introduction(geral, '', 'McDonalds', { withClosing: false })).toBe('Olá! Aqui é Mônika, da McDonalds.')
    expect(introduction(geral, '', 'McDonalds')).toBe('Olá! Aqui é Mônika, da McDonalds. Como posso te ajudar?')
    expect(introduction({ ...geral, saudacao: 'Bem-vindo!' }, '', 'McDonalds', { withClosing: false })).toBe('Olá! Aqui é Mônika, da McDonalds. Bem-vindo!')
  })
})
