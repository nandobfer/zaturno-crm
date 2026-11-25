/**
 * Faixa de custo do WhatsApp no topo (ZC-45). Módulo PURO: texto e regra de reaparecimento. Fechada, a faixa volta no
 * dia seguinte ou quando o gasto sobe de faixa (aviso → crítico → limite atingido).
 */

export type CostBannerLevel = "aviso" | "critico" | "atingido"

export interface CostBannerDto {
    /** `null` = sem faixa (tipo desligado, faixa desligada, abaixo do aviso ou sem permissão). */
    nivel: CostBannerLevel | null
    percent: number | null
}

export interface CostBannerDismissal {
    /** Dia (aaaa-mm-dd, local) em que a faixa foi fechada. */
    dia: string
    nivel: CostBannerLevel
}

const RANK: Record<CostBannerLevel, number> = { aviso: 0, critico: 1, atingido: 2 }

export function costBannerMessage(nivel: CostBannerLevel, percent: number): string {
    return nivel === "atingido" ? "O limite mensal de gasto com WhatsApp foi atingido" : `O gasto com WhatsApp chegou a ${percent}% do limite mensal`
}

export function shouldShowCostBanner(banner: CostBannerDto | undefined, dismissal: CostBannerDismissal | null, today: string): boolean {
    if (!banner?.nivel) return false
    if (!dismissal || dismissal.dia !== today) return true
    return RANK[banner.nivel] > RANK[dismissal.nivel]
}
