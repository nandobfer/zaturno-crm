import { LOST_REASONS } from "@/features/funnel/constants"

/**
 * Cotação não fechada (GO-DEV-968, issue #244): constantes compartilhadas pelo Segmento da campanha,
 * pelos públicos prontos e pela Lista do funil. Sem Mongoose nem React.
 */

export const UNCLOSED_SITUATIONS = ["perdida", "vencida"] as const
export type UnclosedSituation = (typeof UNCLOSED_SITUATIONS)[number]

export const UNCLOSED_SITUATION_LABEL: Record<UnclosedSituation, string> = { perdida: "Perdida", vencida: "Vencida" }

/** Motivos da perda como chaves estáveis; o texto é o de `LOST_REASONS`. "outro" cobre o texto livre. */
export const UNCLOSED_REASONS = ["preco", "concorrente", "sem_necessidade", "sem_retorno", "outro"] as const
export type UnclosedReason = (typeof UNCLOSED_REASONS)[number]

export const UNCLOSED_REASON_LABEL: Record<UnclosedReason, string> = {
    preco: LOST_REASONS[0],
    concorrente: LOST_REASONS[1],
    sem_necessidade: LOST_REASONS[2],
    sem_retorno: LOST_REASONS[3],
    outro: LOST_REASONS[4],
}

const FIXED_REASON_KEYS = UNCLOSED_REASONS.filter((key) => key !== "outro")

/**
 * Chave do motivo gravado no lead. O diálogo de perda grava o texto livre no lugar de "Outro", então tudo
 * que não for um dos quatro motivos fixos é "outro".
 */
export function reasonKeyOf(motivoPerda: string | null | undefined): UnclosedReason {
    const text = (motivoPerda ?? "").trim().toLowerCase()
    return FIXED_REASON_KEYS.find((key) => UNCLOSED_REASON_LABEL[key].toLowerCase() === text) ?? "outro"
}

/** Atalhos do período (data de envio da cotação); sem atalho, as datas escolhidas ("Entre datas"). */
export const UNCLOSED_PERIOD_SHORTCUTS = ["ultimos_30_dias", "ultimos_60_dias", "ultimos_90_dias", "ultimos_180_dias"] as const
export type UnclosedPeriodShortcut = (typeof UNCLOSED_PERIOD_SHORTCUTS)[number]

export const UNCLOSED_PERIOD_SHORTCUT_LABEL: Record<UnclosedPeriodShortcut, string> = {
    ultimos_30_dias: "Últimos 30 dias",
    ultimos_60_dias: "Últimos 60 dias",
    ultimos_90_dias: "Últimos 90 dias",
    ultimos_180_dias: "Últimos 180 dias",
}

export const UNCLOSED_PERIOD_SHORTCUT_DAYS: Record<UnclosedPeriodShortcut, number> = {
    ultimos_30_dias: 30,
    ultimos_60_dias: 60,
    ultimos_90_dias: 90,
    ultimos_180_dias: 180,
}

/** Produtos escolhidos no recorte (mesmo teto das regras de compra). */
export const UNCLOSED_PRODUCTS_MAX = 50
