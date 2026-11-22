/** Os dois campos do plano anual: digitar um calcula o outro (×12 ou ÷12, 2 casas). Módulo PURO. */

export function round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100
}

export function annualTotalFromMonthly(monthly: number): number {
    return round2(monthly * 12)
}

export function annualMonthlyFromTotal(total: number): number {
    return round2(total / 12)
}

/** Coerentes quando um é o outro calculado (em qualquer sentido, por causa do arredondamento). */
export function annualPricesMatch(monthly: number, total: number): boolean {
    return annualTotalFromMonthly(monthly) === round2(total) || annualMonthlyFromTotal(total) === round2(monthly)
}
