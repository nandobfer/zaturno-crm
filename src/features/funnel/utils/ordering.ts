/**
 * Ordem dos cards numa coluna (research R7): número; novo card no TOPO (`min − 1024`); soltar
 * entre A e B usa a média; rebalanceia a coluna quando a diferença fica menor que 1e-6.
 * A ordem só muda por ação do usuário (FR-024).
 */

export const ORDER_STEP = 1024
export const ORDER_EPSILON = 1e-6

export function topOrder(currentMin: number | null | undefined): number {
    return currentMin === null || currentMin === undefined ? 0 : currentMin - ORDER_STEP
}

/**
 * Posição ao soltar: `before` = ordem do card que fica ACIMA; `after` = do card que fica ABAIXO.
 * Devolve `null` quando não há espaço numérico (rebalancear antes).
 */
export function orderBetween(before: number | null | undefined, after: number | null | undefined): number | null {
    const hasBefore = before !== null && before !== undefined
    const hasAfter = after !== null && after !== undefined
    if (!hasBefore && !hasAfter) return 0
    if (!hasBefore) return after! - ORDER_STEP
    if (!hasAfter) return before! + ORDER_STEP
    if (Math.abs(after! - before!) < ORDER_EPSILON) return null
    return (before! + after!) / 2
}

export function needsRebalance(before: number, after: number): boolean {
    return Math.abs(after - before) < ORDER_EPSILON
}

/** Ordens espaçadas para a coluna inteira, preservando a sequência atual. */
export function rebalance<T extends { id: string }>(items: readonly T[]): Map<string, number> {
    return new Map(items.map((item, index) => [item.id, index * ORDER_STEP]))
}
