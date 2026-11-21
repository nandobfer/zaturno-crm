import { PLAN_PERIOD_SUFFIX, type PlanPeriod } from "../constants"

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

/** "R$ 199,00" (o espaço do Intl vira espaço comum, para o texto ser previsível). */
export function formatPlanPrice(preco: number): string {
    return BRL.format(preco).replace(/\u00a0/g, " ")
}

/** "/mês" ou "/ano". */
export function planPeriodSuffix(periodo: PlanPeriod): string {
    return PLAN_PERIOD_SUFFIX[periodo]
}
