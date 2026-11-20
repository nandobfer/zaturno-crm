/**
 * Tendência contra o período anterior de mesmo tamanho (FR-063): variação menor que 2% é
 * "estável"; sem comparação (período total, anterior inexistente ou zero) é "sem base anterior".
 */

export type Trend = "alta" | "baixa" | "estavel" | "sem_base"

export interface Indicator {
    valor: number
    anterior: number | null
    tendencia: Trend
}

export const STABLE_THRESHOLD = 0.02

export function trend(valor: number, anterior: number | null | undefined): Trend {
    if (anterior === null || anterior === undefined || anterior === 0) return "sem_base"
    const variation = (valor - anterior) / Math.abs(anterior)
    if (Math.abs(variation) < STABLE_THRESHOLD) return "estavel"
    return variation > 0 ? "alta" : "baixa"
}

export function indicator(valor: number, anterior: number | null | undefined): Indicator {
    return { valor, anterior: anterior ?? null, tendencia: trend(valor, anterior) }
}

export const TREND_LABEL: Record<Trend, string> = {
    alta: "em alta",
    baixa: "em queda",
    estavel: "estável",
    sem_base: "sem base anterior",
}
