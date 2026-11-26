import { describeBusinessStart, isBusinessTime, nextBusinessStart } from "@/features/conversations/utils/business-time"
import {
    BOLSAO_DESTINATION_TEXT,
    EXTRA_OFFER_PLAYS,
    FIXED_RULES,
    PRICE_RULE,
    QUOTE_DEPENDENT_TRIGGERS,
    STOCK_RULE,
    STOCK_TRIGGERS,
    TRIGGER_REASONS,
    type HandoffReason,
    type TriggerReason,
    type NotOfferedReason,
    type Play,
    type PlaySituation,
    type Segment,
} from "../constants"
import type { GeneralSettings, SalesAgentConfig, TopicsSettings } from "../schemas"

/** Regras puras do Agente Vendedor (issue #30). */

// ── Quando o agente atende ──────────────────────────────────────────────────

export interface EligibilityInput {
    /** Agente ligado na empresa e serviço de IA disponível. */
    agentOn: boolean
    aiAvailable: boolean
    responsavelId: string | null
    optOut: boolean
    /** Etapa do lead em andamento do contato/cliente; `null` sem lead. */
    leadStage: string | null
    /**
     * Colunas em que o agente atua: as das automações de entrada e de resposta do quadro da empresa
     * (`agentStages`, ZC-29). Padrão: as de fábrica, Prospecção e Lead.
     */
    agentStages?: readonly string[]
    /** Situação do agente na conversa: `passada` = aguardando o vendedor. */
    agentStatus: "atendendo" | "passada" | null
    /**
     * WhatsApp Web (ZC-47, R4 "Pausar por um tempo"): alguém respondeu pelo celular e o agente fica sem responder
     * nesta conversa até esta data.
     */
    pausedUntil?: Date | null
    now?: Date
}

export type EligibilityResult = { eligible: true } | { eligible: false; reason: "desligado" | "ia_indisponivel" | "responsavel" | "opt_out" | "etapa" | "aguardando_vendedor" | "pausado" }

/**
 * O agente responde só quando TODAS valem: ligado, IA disponível, conversa sem responsável, sem
 * opt-out, lead numa das colunas do agente (entrada e resposta; de fábrica, Prospecção e Lead) e conversa
 * que ele não passou e aguarda o vendedor.
 */
export function agentEligibility(input: EligibilityInput): EligibilityResult {
    if (!input.agentOn) return { eligible: false, reason: "desligado" }
    if (!input.aiAvailable) return { eligible: false, reason: "ia_indisponivel" }
    if (input.optOut) return { eligible: false, reason: "opt_out" }
    if (input.responsavelId) return { eligible: false, reason: "responsavel" }
    if (input.agentStatus === "passada") return { eligible: false, reason: "aguardando_vendedor" }
    if (input.pausedUntil && new Date(input.pausedUntil).getTime() > (input.now ?? new Date()).getTime()) return { eligible: false, reason: "pausado" }
    if (!inAgentStage(input.leadStage, input.agentStages)) return { eligible: false, reason: "etapa" }
    return { eligible: true }
}

const DEFAULT_AGENT_STAGES = ["prospeccao", "lead"] as const

/** Lead numa das colunas em que o agente atua. */
export const inAgentStage = (leadStage: string | null, agentStages: readonly string[] = DEFAULT_AGENT_STAGES): boolean => Boolean(leadStage && agentStages.includes(leadStage))

/** "Devolver ao agente": agente ligado e lead numa das colunas do agente, sem opt-out. */
export function canReturnToAgent(input: { agentOn: boolean; leadStage: string | null; optOut: boolean; agentStages?: readonly string[] }): boolean {
    return input.agentOn && !input.optOut && inAgentStage(input.leadStage, input.agentStages)
}

/**
 * Conversa devolvida ao agente que ainda espera a mensagem do cliente: "Agente atendendo" sem
 * atendimento aberto (`sessionId` vazio). Fica com o agente sem prazo — fora do Bolsão e da
 * carteira — e o atendimento (com a janela de 24 h) só abre quando o cliente escreve.
 */
export function isReturnedAwaitingClient(agente: { status: string; sessionId?: unknown } | null | undefined): boolean {
    return agente?.status === "atendendo" && !agente.sessionId
}

/** Filtro do Mongo das conversas devolvidas ao agente que esperam o cliente. */
export const RETURNED_AWAITING_CLIENT_FILTER = { "agente.status": "atendendo", "agente.sessionId": null } as const

// ── Segmento ────────────────────────────────────────────────────────────────

/**
 * Primeiro que se aplicar: Prospect (não identificado ou sem compra) → Conta A (Importância alta,
 * issue #87) → Inativo → Em risco → Recorrente.
 */
export function segmentOf(input: { identified: boolean; purchaseStatus: "ativo" | "em_risco" | "inativo" | "sem_compra" | null; importancia?: string | null }): Segment {
    if (!input.identified || !input.purchaseStatus || input.purchaseStatus === "sem_compra") return "prospect"
    if (input.importancia === "alta") return "conta_a"
    if (input.purchaseStatus === "inativo") return "inativo"
    if (input.purchaseStatus === "em_risco") return "em_risco"
    return "recorrente"
}

/** Sorteio do grupo de controle no início do atendimento. */
export function drawGroup(percent: number, random: number = Math.random()): "jogadas" | "controle" {
    return percent > 0 && random * 100 < percent ? "controle" : "jogadas"
}

// ── Ligar ───────────────────────────────────────────────────────────────────

export type EnableTab = "geral" | "qualificacao" | "produtos" | "ia"
export interface MissingItem {
    tab: EnableTab
    label: string
}

/** O que falta para ligar: serviço de IA, nome, ao menos uma pergunta e ao menos um produto ativo. */
export function missingToEnable(config: Pick<SalesAgentConfig, "geral" | "qualificacao">, ctx: { aiAvailable: boolean; activeProducts: number }): MissingItem[] {
    const missing: MissingItem[] = []
    if (!ctx.aiAvailable) missing.push({ tab: "ia", label: "o serviço de IA disponível" })
    if (config.geral.nome.trim().length < 2) missing.push({ tab: "geral", label: "o nome do agente" })
    if (config.qualificacao.length === 0) missing.push({ tab: "qualificacao", label: "uma pergunta de qualificação" })
    if (ctx.activeProducts === 0) missing.push({ tab: "produtos", label: "um produto ativo" })
    return missing
}

export function missingMessage(missing: readonly MissingItem[]): string {
    const labels = missing.map((item) => item.label)
    const list = labels.length <= 1 ? labels.join("") : `${labels.slice(0, -1).join(", ")} e ${labels[labels.length - 1]}`
    return `Para ligar o agente, falta: ${list}.`
}

// ── Fichas ──────────────────────────────────────────────────────────────────

/**
 * A família superior não pode ser a própria família nem formar ciclo. Devolve a mensagem do erro
 * ("{família} já é superior a {outra}. Escolha outra família.") ou `null`.
 */
export function superiorFamilyError(familia: string, superior: string | null, superiors: ReadonlyMap<string, string | null>): string | null {
    if (!superior) return null
    if (superior === familia) return `${familia} não pode ser superior a ela mesma. Escolha outra família.`
    let current: string | null = superior
    const seen = new Set<string>()
    while (current && !seen.has(current)) {
        seen.add(current)
        const next: string | null = current === familia ? null : (superiors.get(current) ?? null)
        if (next === familia) return `${familia} já é superior a ${current}. Escolha outra família.`
        current = next
    }
    return null
}

// ── Mensagens ───────────────────────────────────────────────────────────────

/**
 * O que um novo atendimento herda do anterior do mesmo contato (sessão persistente): já apresentado,
 * a qualificação, os produtos apresentados e as ferramentas usadas. Escolhidos, jogadas, contadores
 * e passagem são de cada atendimento.
 */
export function carryOverFrom<Q extends object, R extends object, I>(
    previous: { apresentado?: boolean; qualificacao?: Q[]; considerados?: I[]; ferramentas?: R[] } | null,
): { apresentado: boolean; qualificacao: Q[]; considerados: I[]; ferramentas: R[] } {
    if (!previous) return { apresentado: false, qualificacao: [], considerados: [], ferramentas: [] }
    return {
        apresentado: Boolean(previous.apresentado),
        qualificacao: (previous.qualificacao ?? []).map((info) => ({ ...info })),
        considerados: [...(previous.considerados ?? [])],
        ferramentas: (previous.ferramentas ?? []).map((record) => ({ ...record })),
    }
}

export const firstName = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] ?? ""

export const DEFAULT_INTRO_CLOSING = "Como posso te ajudar?"

/**
 * Apresentação da primeira resposta do atendimento. A saudação configurada sempre entra; o fecho
 * padrão ("Como posso te ajudar?") só quando o agente não manda nada depois (`withClosing`), para
 * não repetir a pergunta que o modelo já faz.
 */
export function introduction(geral: Pick<GeneralSettings, "nome" | "apresentarComoAssistente" | "saudacao">, clientFirstName: string, companyName: string, options: { withClosing?: boolean } = {}): string {
    const hello = clientFirstName ? `Olá, ${clientFirstName}!` : "Olá!"
    const who = geral.apresentarComoAssistente ? `Aqui é ${geral.nome}, assistente virtual da ${companyName}.` : `Aqui é ${geral.nome}, da ${companyName}.`
    const closing = geral.saudacao.trim() || (options.withClosing === false ? "" : DEFAULT_INTRO_CLOSING)
    return [hello, who, closing].filter(Boolean).join(" ")
}

const GREETING_WORD = String.raw`(?:ol[áa]|oi+|opa|e\s+a[íi]|bom\s+dia|boa\s+tarde|boa\s+noite|sauda[çc][õo]es)(?![\p{L}])(?:\s*,?\s*[\p{Lu}][\p{L}]*(?=\s*[!.,]))?`
const WELLBEING = String.raw`(?:tudo\s+(?:bem|bom|certo|joia|jóia)|como\s+vai|como\s+voc[êe]\s+est[áa])(?![\p{L}])(?:\s+com\s+voc[êe]|\s+por\s+a[íi])?`
const GREETING_START = new RegExp(String.raw`^\s*(?:(?:${GREETING_WORD}|${WELLBEING})\s*[!?.,]+\s*(?:[\p{Extended_Pictographic}\uFE0F]\s*)*)+`, "iu")

/**
 * Tira cumprimentos do início do texto ("Olá! Tudo bem?", "Oi, João!", "Bom dia.") — na primeira
 * resposta o CRM já enviou a apresentação. Cumprimento no meio do texto fica. Primeira letra
 * restante volta a maiúscula.
 */
export function stripLeadingGreeting(text: string): string {
    const rest = text.replace(GREETING_START, "").trim()
    if (rest === text.trim()) return rest
    return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : ""
}

/** Divide em até `maxParts` mensagens de no máximo `max` caracteres (em parágrafos, frases ou palavras). */
export function splitMessages(text: string, max: number, maxParts = 3): string[] {
    const clean = text.trim()
    if (!clean) return []
    const parts: string[] = []
    let rest = clean
    while (rest.length > 0 && parts.length < maxParts) {
        if (rest.length <= max) {
            parts.push(rest)
            rest = ""
            break
        }
        const slice = rest.slice(0, max)
        const cut = Math.max(slice.lastIndexOf("\n\n"), slice.lastIndexOf(". "), slice.lastIndexOf("? "), slice.lastIndexOf("! "))
        const at = cut > max * 0.4 ? cut + 1 : slice.lastIndexOf(" ") > max * 0.4 ? slice.lastIndexOf(" ") : max
        parts.push(rest.slice(0, at).trim())
        rest = rest.slice(at).trim()
    }
    if (rest && parts.length) {
        const last = parts[parts.length - 1]!
        parts[parts.length - 1] = last.length + 1 >= max ? `${last.slice(0, max - 1).trimEnd()}…` : `${last}…`
    }
    return parts
}

/** Valor em dinheiro, faixa ou percentual de desconto na resposta: nunca vai ao cliente. */
export function mentionsMoney(text: string): boolean {
    return /R\$\s?\d|\d[\d.,]*\s?(reais|real)\b|\b\d+\s?%\s?(de\s)?(desconto|off)\b|\bpre[çc]o\s+(de|é|e|fica|sai)\s+\d/i.test(text)
}

/**
 * Gatilhos como valem: com "Pedido de cotação" desligado (o agente envia a cotação), "Pedido de
 * preço" e "Quer comprar" também ficam desligados. Configuração antiga sem o campo = ligado.
 */
export function normalizeTriggers(gatilhos: Partial<TopicsSettings["gatilhos"]> | null | undefined): TopicsSettings["gatilhos"] {
    const out = Object.fromEntries(TRIGGER_REASONS.map((reason) => [reason, gatilhos?.[reason] !== false])) as TopicsSettings["gatilhos"]
    if (!out.pedido_cotacao) for (const reason of QUOTE_DEPENDENT_TRIGGERS) out[reason] = false
    return out
}

/**
 * Gatilho de passagem ligado na empresa? Motivos que não são gatilhos configuráveis (assunto
 * proibido, volume, sem avanço…) têm regra própria e respondem `true`.
 */
export function triggerEnabled(assuntos: Pick<TopicsSettings, "gatilhos">, reason: HandoffReason): boolean {
    return (TRIGGER_REASONS as readonly HandoffReason[]).includes(reason) ? normalizeTriggers(assuntos.gatilhos)[reason as TriggerReason] : true
}

/** O agente envia cotação? Só com "Pedido de cotação" desligado (preço e compra vão junto). */
export const agentSendsQuotes = (assuntos: Pick<TopicsSettings, "gatilhos">) => !triggerEnabled(assuntos, "pedido_cotacao")

/** O agente informa preço? Só com "Pedido de preço" desligado. */
export const agentTellsPrices = (assuntos: Pick<TopicsSettings, "gatilhos">) => !triggerEnabled(assuntos, "pedido_preco")

const MONEY_PATTERN = /R\$\s?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)|(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s?reais\b/gi

/** Valores em reais citados no texto ("R$ 24.990,00", "R$24990", "1.500 reais"). */
export function moneyValues(text: string): number[] {
    const values: number[] = []
    for (const match of text.matchAll(MONEY_PATTERN)) {
        const raw = (match[1] ?? match[2] ?? "").replace(/\./g, "").replace(",", ".")
        const value = Number(raw)
        if (Number.isFinite(value)) values.push(value)
    }
    return values
}

/** Valores em reais do texto que NÃO vieram das consultas de preço do atendimento. */
export function unconfirmedMoney(text: string, allowed: readonly number[]): number[] {
    return moneyValues(text).filter((value) => !allowed.some((known) => Math.abs(known - value) < 0.01))
}

/** Chave dos itens de uma cotação (mesmos produtos e quantidades = mesma cotação). */
export function quoteItemsKey(itens: ReadonlyArray<{ productId: string; quantidade: number }>): string {
    return [...itens]
        .map((item) => `${item.productId}:${item.quantidade}`)
        .sort()
        .join("|")
}

/**
 * Regras fixas do prompt: a proibição de revelar preço só com "Pedido de preço" ligado e, com a
 * fonte de estoque na empresa (issue #116), a regra do estoque (só se há ou não, sem quantidade).
 */
export function fixedRules(assuntos: Pick<TopicsSettings, "gatilhos">, options: { estoque?: boolean } = {}): string[] {
    const [first, ...rest] = FIXED_RULES
    const rules = triggerEnabled(assuntos, "pedido_preco") ? [first, PRICE_RULE, ...rest] : [first, ...rest]
    return options.estoque ? [...rules, STOCK_RULE] : rules
}

/** Gatilho que vale neste atendimento: o de estoque só com a fonte de estoque na empresa. */
export function triggerApplies(reason: HandoffReason, context: { estoque?: boolean }): boolean {
    return context.estoque === true || !(STOCK_TRIGGERS as readonly HandoffReason[]).includes(reason)
}

const TEXT_TRIGGERS: ReadonlyArray<[HandoffReason, RegExp]> = [
    ["pediu_pessoa", /\b(falar|conversar|atendimento)\s+(com\s+)?(uma?\s+)?(pessoa|humano|atendente|vendedor|gente de verdade)\b|\bquero (um|uma) (atendente|pessoa|humano|vendedor)\b/],
    ["pedido_cotacao", /\b(cotacao|cotar|orcamento|proposta)\b/],
    ["pedido_preco", /\b(quanto (custa|sai|fica|e)|qual (o )?(valor|preco)|preco|desconto|condic(ao|oes) de pagamento|parcel\w*|a vista)\b/],
    ["quer_comprar", /\b(pode mandar|quero (comprar|fechar|levar)|vou (comprar|levar|fechar)|fechar (o )?pedido|fecha (pra|para) mim|manda \d+)\b/],
]

/**
 * Gatilhos detectados no texto do cliente (rede de segurança além do modelo): pedido de cotação,
 * de preço, de compra ou de uma pessoa. Devolve o primeiro, na ordem de precedência, que estiver
 * ligado (`isEnabled`).
 */
export function detectFixedTrigger(text: string | null | undefined, isEnabled: (reason: HandoffReason) => boolean = () => true): HandoffReason | null {
    if (!text) return null
    const t = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    return TEXT_TRIGGERS.find(([reason, pattern]) => isEnabled(reason) && pattern.test(t))?.[0] ?? null
}

/**
 * Mensagem de passagem: destino (vendedor ou "um de nossos vendedores") e, fora do expediente, o
 * próximo início do horário comercial ("amanhã"/"na segunda" a partir das 8h).
 */
export function handoffMessage(input: { sellerFirstName: string | null; now: Date; motivo?: HandoffReason }): string {
    const destino = input.sellerFirstName ? `o vendedor ${input.sellerFirstName}` : BOLSAO_DESTINATION_TEXT
    // Pergunta técnica sem resposta (issue #285): o agente diz que vai confirmar a informação.
    const lead = input.motivo === "pergunta_tecnica_sem_resposta" ? `Vou confirmar essa informação com ${destino}` : `Vou passar seu atendimento para ${destino}`
    if (isBusinessTime(input.now)) return `${lead}, que continua com você em instantes.`
    const { dia, hora } = describeBusinessStart(input.now, nextBusinessStart(input.now))
    return `${lead}. Ele continua com você ${dia} a partir das ${hora}.`
}

// ── Jogadas ─────────────────────────────────────────────────────────────────

/**
 * Situação de uma jogada identificada: oferta extra só uma por atendimento (a segunda vira
 * "não oferecida · limite atingido"); no grupo de controle nenhuma jogada é oferecida.
 */
export function playOutcome(input: { play: Play; group: "jogadas" | "controle"; extraOfferDone: boolean; requested: PlaySituation }): { situacao: PlaySituation; motivo: NotOfferedReason | null } {
    if (input.group === "controle") return { situacao: "nao_oferecida", motivo: "controle" }
    if (EXTRA_OFFER_PLAYS.has(input.play) && input.extraOfferDone && input.requested !== "nao_oferecida") return { situacao: "nao_oferecida", motivo: "limite" }
    return { situacao: input.requested, motivo: input.requested === "nao_oferecida" ? "passagem" : null }
}

/** Jogadas disponíveis: ligadas e com o que precisam configurado. */
export function playAvailability(config: SalesAgentConfig["oportunidades"], hasSuperiorFamily: boolean): Record<Play, string | null> {
    const off = "Jogada desligada"
    return {
        recompra: config.jogadas.recompra ? null : off,
        familia_certa: config.jogadas.familia_certa ? null : off,
        completar_conjunto: !config.atributoChave || !config.atributoComplementar ? "Defina o atributo-chave e o complementar para usar esta jogada." : config.jogadas.completar_conjunto ? null : off,
        subir_familia: !hasSuperiorFamily ? "Defina a família superior em alguma ficha para usar esta jogada." : config.jogadas.subir_familia ? null : off,
        reativacao: config.jogadas.reativacao ? null : off,
        volume: config.jogadas.volume ? null : off,
    }
}

// ── Cotação ─────────────────────────────────────────────────────────────────

/** Itens da cotação montada: quantidade não informada entra como 1 e fica "a confirmar". */
export function quoteItemsFrom(chosen: ReadonlyArray<{ productId: string; quantidade: number | null }>): Array<{ productId: string; quantidade: number; aConfirmar: boolean }> {
    const merged = new Map<string, { productId: string; quantidade: number; aConfirmar: boolean }>()
    for (const item of chosen) {
        const quantidade = item.quantidade && item.quantidade > 0 ? Math.round(item.quantidade) : 1
        const aConfirmar = !(item.quantidade && item.quantidade > 0)
        const current = merged.get(item.productId)
        merged.set(item.productId, current ? { ...current, quantidade: aConfirmar ? current.quantidade : quantidade, aConfirmar: current.aConfirmar && aConfirmar } : { productId: item.productId, quantidade, aConfirmar })
    }
    return [...merged.values()]
}
