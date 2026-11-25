import { PLAN_FEATURES, type PlanLimitFeatureId } from "@/features/plans/features"
import type { PlanUsageItemDto } from "../types"
import { usageLevel, usagePercent } from "./usage-level"

/** Faixa do topo (ZC-12). Módulo PURO. */

export interface RedUsage {
    feature: PlanLimitFeatureId
    percent: number
}

export interface BannerDismissal {
    /** Dia (aaaa-mm-dd, local) em que a faixa foi fechada. */
    dia: string
    /** Recursos que estavam no vermelho quando a faixa foi fechada. */
    features: string[]
}

/**
 * Recursos no vermelho (≥ segundo ponto), do mais usado para o menos usado. O gasto com WhatsApp (ZC-45) fica fora: a
 * faixa dele vem só do alerta de custo (R7).
 */
export function redUsages(uso: readonly PlanUsageItemDto[], limiares: { alerta: number; critico: number }): RedUsage[] {
    return uso
        .filter((item) => PLAN_FEATURES[item.feature].kind !== "gasto")
        .map((item) => ({ feature: item.feature, percent: usagePercent(item.usado, item.limite) }))
        .filter((item): item is RedUsage => item.percent !== null && usageLevel(item.percent, limiares) === "critico")
        .sort((a, b) => b.percent - a.percent)
}

/** A faixa fechada volta no dia seguinte ou quando outro recurso entra no vermelho. */
export function shouldShowBanner(red: readonly RedUsage[], dismissal: BannerDismissal | null, today: string): boolean {
    if (red.length === 0) return false
    if (!dismissal || dismissal.dia !== today) return true
    return red.some((item) => !dismissal.features.includes(item.feature))
}

export function localDay(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
