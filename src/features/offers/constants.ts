/** Constantes das ofertas compartilhadas por modelo, API e telas (sem dependência do Mongoose). */

/**
 * Desconto de um produto na oferta: percentual sobre o preço do produto, valor abatido do preço ou
 * preço promocional fixo (não acompanha mudanças no preço do produto).
 */
export const DISCOUNT_TYPES = ["percentual", "valor", "preco_fixo"] as const
export type DiscountType = (typeof DISCOUNT_TYPES)[number]

export const DISCOUNT_TYPE_LABEL: Record<DiscountType, string> = {
    percentual: "Desconto em %",
    valor: "Desconto em R$",
    preco_fixo: "Preço promocional",
}

export interface Discount {
    tipo: DiscountType
    valor: number
}

/** Situação exibida da oferta: vem do interruptor "ativa" e da vigência (nunca é gravada). */
export const OFFER_SITUATIONS = ["vigente", "agendada", "encerrada", "inativa"] as const
export type OfferSituation = (typeof OFFER_SITUATIONS)[number]

export const OFFER_SITUATION_LABEL: Record<OfferSituation, string> = {
    vigente: "Vigente",
    agendada: "Agendada",
    encerrada: "Encerrada",
    inativa: "Inativa",
}

/** Campanhas nesses status já divulgam a oferta: itens, preços e vigência ficam travados. */
export const OFFER_LOCKING_CAMPAIGN_STATUSES = ["aguardando_aprovacao", "agendada", "em_disparo", "pausada"] as const

/** Evento de tempo real (canais da empresa) quando ofertas mudam. */
export const OFFERS_EVENT = "offers-updated"

const round2 = (value: number) => Math.round(value * 100) / 100

/** Todo produto da oferta precisa de preço final maior que zero (#54). */
export const FINAL_PRICE_MESSAGE = "O preço final precisa ser maior que R$ 0,00"

/** Preço final do produto na oferta (nunca negativo, 2 casas). */
export function finalPrice(preco: number, desconto: Discount): number {
    const raw = desconto.tipo === "percentual" ? preco * (1 - desconto.valor / 100) : desconto.tipo === "valor" ? preco - desconto.valor : desconto.valor
    return Math.max(0, round2(raw))
}

/** Erro de consistência do desconto contra o preço do produto, ou `null`. */
export function discountError(preco: number, desconto: Discount): string | null {
    // Desconto zero é permitido (0% ou R$ 0): o produto fica pelo preço cheio.
    if (desconto.tipo === "percentual" && (desconto.valor < 0 || desconto.valor > 100)) return "O desconto em % deve estar entre 0 e 100"
    if (desconto.tipo === "valor" && desconto.valor < 0) return "O desconto em R$ não pode ser negativo"
    if (desconto.tipo === "valor" && desconto.valor > preco) return "O desconto é maior que o preço do produto"
    if (desconto.tipo === "preco_fixo" && desconto.valor < 0) return "O preço promocional não pode ser negativo"
    if (desconto.tipo === "preco_fixo" && desconto.valor > preco) return "O preço promocional é maior que o preço do produto"
    // 100%, desconto em R$ igual ao preço, promocional 0 ou produto com preço 0 (dados antigos).
    if (finalPrice(preco, desconto) <= 0) return FINAL_PRICE_MESSAGE
    return null
}

interface SituationInput {
    ativa: boolean
    /** `fim: null` = vigência indeterminada. */
    vigencia: { inicio: string | Date; fim: string | Date | null }
}

export function offerSituation(offer: SituationInput, now = new Date()): OfferSituation {
    if (!offer.ativa) return "inativa"
    if (offer.vigencia.fim && new Date(offer.vigencia.fim).getTime() < now.getTime()) return "encerrada"
    if (new Date(offer.vigencia.inicio).getTime() > now.getTime()) return "agendada"
    return "vigente"
}

/** Oferta que pode ir para uma campanha: ativa e ainda não encerrada (vigente ou agendada). */
export function isSelectableOffer(offer: SituationInput, now = new Date()): boolean {
    const situation = offerSituation(offer, now)
    return situation === "vigente" || situation === "agendada"
}

/** Campanha com oferta sem nenhum produto com preço final maior que zero (#132): a mesma mensagem na tela e na API. */
export const OFFER_WITHOUT_PRICE_MESSAGE = "A oferta escolhida não tem produto com preço maior que R$ 0,00: corrija os preços, escolha outra oferta, produtos avulsos ou siga sem oferta."

/** Dia (`yyyy-MM-dd`) no horário de Brasília. */
export function brasiliaDay(value: Date | string): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date(value))
}

/** Início (00:00) e fim (23:59:59.999) de um dia `yyyy-MM-dd` no horário de Brasília. */
export function brasiliaDayStart(day: string): Date {
    return new Date(`${day}T00:00:00.000-03:00`)
}

export function brasiliaDayEnd(day: string): Date {
    return new Date(`${day}T23:59:59.999-03:00`)
}

/** Filtro Mongo "vigência ainda não terminou em `date`" (fim no futuro ou indeterminada). */
export const endsOnOrAfter = (date: Date) => ({ $or: [{ "vigencia.fim": null }, { "vigencia.fim": { $gte: date } }] })
