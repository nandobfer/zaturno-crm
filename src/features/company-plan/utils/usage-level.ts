import { PLAN_FEATURES, type PlanLimitFeatureId } from "@/features/plans/features"
import type { PlanLimitDetails } from "../types"

export type UsageLevel = "ok" | "alerta" | "critico"

/**
 * Percentual usado (0–100+), ou `null` sem limite. Arredonda para baixo: 100% só quando `usado >= limite` (o mesmo ponto
 * do bloqueio), nunca antes. Limite 0 = recurso indisponível (100%).
 */
export function usagePercent(usado: number, limite: number | null): number | null {
    if (limite === null) return null
    if (limite <= 0) return 100
    // Multiplica antes de dividir: exato para inteiros ((57 / 100) * 100 daria 56,999…).
    const percent = Math.floor((usado * 100) / limite)
    return usado >= limite ? Math.max(100, percent) : Math.min(99, percent)
}

/** Verde até o primeiro ponto, amarelo entre os pontos e vermelho a partir do segundo (inclusive 100%). */
export function usageLevel(percent: number | null, limiares: { alerta: number; critico: number }): UsageLevel {
    if (percent === null) return "ok"
    if (percent >= limiares.critico) return "critico"
    if (percent >= limiares.alerta) return "alerta"
    return "ok"
}

const NUMBER = new Intl.NumberFormat("pt-BR")
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

/** Valor de uma feature: em R$ nas de gasto (ZC-45), contagem nas demais. */
export function formatFeatureValue(feature: PlanLimitFeatureId, value: number): string {
    return PLAN_FEATURES[feature].kind === "gasto" ? BRL.format(value) : NUMBER.format(value)
}

/** Percentual de uma feature: as de gasto (R$) em centavos inteiros, para o mesmo ponto do bloqueio. */
export function featureUsagePercent(feature: PlanLimitFeatureId, usado: number, limite: number | null): number | null {
    if (PLAN_FEATURES[feature].kind !== "gasto" || limite === null) return usagePercent(usado, limite)
    return usagePercent(Math.round(usado * 100), Math.round(limite * 100))
}

/** "Seu plano Lua permite 5 clientes cadastrados. Para continuar, melhore o seu plano." (+ saldo em lote). */
export function planLimitMessage(details: PlanLimitDetails, batch = false): string {
    const resource = PLAN_FEATURES[details.feature].resource
    const base = `Seu plano ${details.plano} permite ${formatFeatureValue(details.feature, details.limite)} ${resource}. Para continuar, melhore o seu plano.`
    if (!batch) return base
    return `${base} Esta operação precisa de ${NUMBER.format(details.necessario)}, e restam ${NUMBER.format(details.saldo)}.`
}

/** Faixa do topo: "Você já usou 96% de clientes cadastrados do seu plano." / "Você atingiu o limite de …". */
export function planBannerMessage(feature: PlanLimitFeatureId, percent: number): string {
    const resource = PLAN_FEATURES[feature].resource
    return percent >= 100 ? `Você atingiu o limite de ${resource} do seu plano.` : `Você já usou ${percent}% de ${resource} do seu plano.`
}
