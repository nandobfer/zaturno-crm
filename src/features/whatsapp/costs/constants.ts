/**
 * Custos do WhatsApp (ZC-45): categorias de cobrança da Meta, origens dos envios, comportamentos ao atingir o limite e
 * textos. Módulo PURO (tela e servidor).
 */

/** Categorias de cobrança da Meta (`pricing_category`), na ordem da tabela de preços (R4). */
export const KNOWN_PRICING_CATEGORIES = ["MARKETING", "MARKETING_LITE", "UTILITY", "AUTHENTICATION", "AUTHENTICATION_INTERNATIONAL", "SERVICE", "REFERRAL_CONVERSION"] as const
export type KnownPricingCategory = (typeof KNOWN_PRICING_CATEGORIES)[number]

export const PRICING_CATEGORY_LABELS: Record<KnownPricingCategory, string> = {
    MARKETING: "Marketing",
    MARKETING_LITE: "Marketing Lite",
    UTILITY: "Utilidade",
    AUTHENTICATION: "Autenticação",
    AUTHENTICATION_INTERNATIONAL: "Autenticação internacional",
    SERVICE: "Atendimento (janela de 24 h) / Serviço",
    REFERRAL_CONVERSION: "Conversão de indicação (anúncio)",
}

/** Item da tabela de preços com a franquia grátis mensal de mensagens de serviço por número. */
export const SERVICE_FREE_TIER_ITEM = "franquia_servico"
export const DEFAULT_SERVICE_FREE_TIER = 1000
export const SERVICE_FREE_TIER_LABEL = "Franquia grátis de serviço (mensagens por número/mês)"

/** Linhas especiais da tabela "Consumo por categoria". */
export const COST_ROW_FREE = "GRATUITAS"
export const COST_ROW_NO_PRICE = "SEM_PRECO"
export const COST_ROW_UNKNOWN = "NAO_INFORMADA"
export const COST_ROW_PENDING = "A_CONFIRMAR"
export const SPECIAL_ROW_LABELS: Record<string, string> = {
    [COST_ROW_FREE]: "Gratuitas",
    [COST_ROW_PENDING]: "A confirmar pela Meta",
    [COST_ROW_NO_PRICE]: "Sem preço",
    [COST_ROW_UNKNOWN]: "Categoria não informada",
}

/** Origem de cada envio: derivada de quem enviou, nunca escolhida pela pessoa. */
export const SEND_ORIGINS = ["campanha", "agente", "manual", "automatico", "outros"] as const
export type SendOrigin = (typeof SEND_ORIGINS)[number]

export const SEND_ORIGIN_LABELS: Record<SendOrigin, string> = {
    campanha: "Campanhas",
    agente: "Agente Atendente",
    manual: "Atendimento manual",
    automatico: "Envios automáticos",
    outros: "Outros / não identificado",
}

/** O que acontece ao atingir um limite (R1), do mais brando ao mais rígido. */
export const SPEND_ACTIONS = ["so_avisar", "pausar_campanhas", "bloquear_templates", "bloquear_todos"] as const
export type SpendAction = (typeof SPEND_ACTIONS)[number]

export const SPEND_ACTION_LABELS: Record<SpendAction, string> = {
    so_avisar: "Só avisar",
    pausar_campanhas: "Pausar campanhas",
    bloquear_templates: "Bloquear templates",
    bloquear_todos: "Bloquear todos os envios",
}

export const SPEND_ACTION_DESCRIPTIONS: Record<SpendAction, string> = {
    so_avisar: "Mostra a barra, o alerta e a faixa; nenhum envio é bloqueado.",
    pausar_campanhas: "As campanhas em disparo pausam sozinhas; o restante continua.",
    bloquear_templates: "Campanhas, envios automáticos e início de conversa por template param; respostas de texto na janela de 24 h continuam.",
    bloquear_todos: "Nenhuma mensagem sai, exceto reações.",
}

export const spendActionRank = (action: SpendAction) => SPEND_ACTIONS.indexOf(action)

/** Erro do envio recusado pelo limite da empresa ou do número. */
export const WHATSAPP_SPEND_LIMIT = "WHATSAPP_SPEND_LIMIT"

export const SPEND_LIMIT_MESSAGES = {
    empresa: "O limite mensal de gasto com WhatsApp da empresa foi atingido.",
    numero: "O limite mensal de gasto com WhatsApp deste número foi atingido.",
} as const

/** Aviso fixo do card de preços. */
export const PRICING_NOTICE = "Os preços são os praticados pela Meta no Brasil. O consumo do Zaturno é uma estimativa; o valor cobrado é o que aparece em 'Custo real na Meta'."

export const REAL_COST_UNAVAILABLE = "Não foi possível consultar a Meta agora"
export const SHARED_NUMBER_NOTICE = "Número usado também por outra empresa: custo rateado pelas mensagens de cada uma."
export const ABOVE_CONSUMPTION_NOTICE = "Este valor já foi ultrapassado neste mês."
export const EMPTY_COSTS_TITLE = "Nenhuma mensagem cobrável no período"
export const FREE_TIER_NOTE = "Mensagens que a Meta ainda não informou como cobradas são estimadas: as de serviço usam a franquia grátis do número no mês do calendário e ficam \"A confirmar pela Meta\" até a Meta informar a cobrança."

/** Conciliação do custo real com o registro de envios (ZC-62). */
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
export function outsideRegistryNotice(custo: string, mensagens: number, registroDesde: string | null): string {
    const antes = registroDesde ? `antes do registro (${registroDesde})` : "antes do registro"
    return `${custo} do custo na Meta vem de ${mensagens} ${plural(mensagens, "mensagem que o Zaturno não contabilizou", "mensagens que o Zaturno não contabilizou")}: enviadas ${antes}, por fora do Zaturno (celular, outro sistema) ou sem confirmação de entrega.`
}
export function notChargedNotice(mensagens: number): string {
    return `A Meta não cobrou ${mensagens} ${plural(mensagens, "mensagem que o Zaturno estimou como cobrável", "mensagens que o Zaturno estimou como cobráveis")} (por exemplo, número de teste da Meta).`
}

/** Evento de tempo real (payload `{}`) quando limites ou o comportamento mudam. */
export const WHATSAPP_COSTS_CHANGED_EVENT = "whatsapp-costs-changed"

/** Valores em micro-reais (inteiros) para não acumular erro de ponto flutuante. */
export const MICROS = 1_000_000
export const toMicros = (reais: number) => Math.round(reais * MICROS)
export const fromMicros = (micros: number) => Math.round(micros / 100) / 10_000

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 })
const BRL_PRICE = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 4 })
export const formatBrl = (reais: number) => BRL.format(reais)
export const formatPrice = (reais: number) => BRL_PRICE.format(reais)

/** Rótulo de uma categoria (conhecida, linha especial ou a chave que a Meta mandou). */
export function categoryLabel(key: string): string {
    if (key in SPECIAL_ROW_LABELS) return SPECIAL_ROW_LABELS[key]!
    if ((KNOWN_PRICING_CATEGORIES as readonly string[]).includes(key)) return PRICING_CATEGORY_LABELS[key as KnownPricingCategory]
    return key
}

export const normalizeCategory = (value: string | null | undefined): string | null => {
    const trimmed = value?.trim()
    return trimmed ? trimmed.toUpperCase() : null
}
