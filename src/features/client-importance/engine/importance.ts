import type { ImportanceLevel } from "../constants"

export interface ImportanceCuts {
    /** Percentual acumulado do faturamento da empresa até onde vai a Alta (1–100). */
    corteAlta: number
    /** Percentual acumulado até onde vai a Média (maior que o da Alta, até 100). */
    corteMedia: number
}

export interface RevenueRow {
    id: string
    /** Faturamento dos últimos 12 meses (`null`/0 = sem faturamento). */
    valor: number | null
}

/**
 * Curva de Pareto da empresa (função pura). Os clientes com faturamento são ordenados do maior para o
 * menor e cada um olha a soma dos ANTERIORES em percentual do total: abaixo do corte de Alta → Alta;
 * abaixo do de Média → Média; o resto → Baixa. Assim o maior cliente é sempre Alta e quem cruza o corte
 * entra na faixa. Empates (mesmo valor) ficam todos na faixa do primeiro deles. Sem faturamento → Sem compra.
 */
export function classifyImportance(rows: readonly RevenueRow[], cuts: ImportanceCuts): Map<string, ImportanceLevel> {
    const result = new Map<string, ImportanceLevel>()
    const withRevenue: Array<{ id: string; valor: number }> = []
    for (const row of rows) {
        if (row.valor !== null && row.valor > 0) withRevenue.push({ id: row.id, valor: row.valor })
        else result.set(row.id, "sem_compra")
    }
    withRevenue.sort((a, b) => b.valor - a.valor || a.id.localeCompare(b.id))
    const total = withRevenue.reduce((sum, row) => sum + row.valor, 0)
    let before = 0
    let previous: { valor: number; level: ImportanceLevel } | null = null
    for (const row of withRevenue) {
        const level: ImportanceLevel =
            previous && previous.valor === row.valor ? previous.level : (before / total) * 100 < cuts.corteAlta ? "alta" : (before / total) * 100 < cuts.corteMedia ? "media" : "baixa"
        result.set(row.id, level)
        previous = { valor: row.valor, level }
        before += row.valor
    }
    return result
}

/** Moeda com 2 casas (somas de ponto flutuante). */
export const roundMoney = (value: number) => Math.round(value * 100) / 100
