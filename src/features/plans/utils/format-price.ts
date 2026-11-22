const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const BRL_SHORT = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0, maximumFractionDigits: 2 })

/** "R$ 199,00" (o espaço do Intl vira espaço comum, para o texto ser previsível). */
export function formatPlanPrice(preco: number): string {
    return BRL.format(preco).replace(/\u00a0/g, " ")
}

/** "R$ 50" / "R$ 8,33": sem centavos quando o valor é inteiro (card do plano). */
export function formatPlanPriceShort(preco: number): string {
    const text = Number.isInteger(preco) ? BRL_SHORT.format(preco) : BRL.format(preco)
    return text.replace(/\u00a0/g, " ")
}

interface PlanPrices {
    precoMensal: number
    precoAnualMensal: number
    precoAnualTotal: number
}

/** Plano com todos os preços em 0 aparece como "Grátis". */
export function isFreePlan(plan: PlanPrices): boolean {
    return plan.precoMensal === 0 && plan.precoAnualMensal === 0 && plan.precoAnualTotal === 0
}

/** "R$ 50/mês" */
export function formatMonthlyPrice(plan: PlanPrices): string {
    return `${formatPlanPriceShort(plan.precoMensal)}/mês`
}

/** "ou R$ 45/mês no plano anual (R$ 540 por ano)" */
export function formatAnnualPrice(plan: PlanPrices): string {
    return `ou ${formatPlanPriceShort(plan.precoAnualMensal)}/mês no plano anual (${formatPlanPriceShort(plan.precoAnualTotal)} por ano)`
}
