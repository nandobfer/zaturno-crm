import type { Filters } from "./schemas"
export interface CommercialRow {
    qualificados: boolean | null
    demonstracoes: boolean | null
    vendas: boolean
    receita?: { moeda: string; valor: number }
    desconhecida: boolean
    semAtendimento: boolean | null
}
export interface Coverage {
    qualificados: boolean
    demonstracoes: boolean
    valores: boolean
    atendimento: boolean
}
export function matches(r: CommercialRow, k: Filters["indicador"]) {
    return !k || k === "leads" || (k === "conversao" ? r.vendas : !!r[k])
}
export function totals(rows: CommercialRow[], coverage: Coverage) {
    const count = (k: Filters["indicador"]) => rows.filter((r) => matches(r, k)).length
    const leads = rows.length,
        vendas = count("vendas"),
        receita: Record<string, number> = {}
    for (const { receita: r } of rows) if (coverage.valores && r) receita[r.moeda] = Math.round(((receita[r.moeda] ?? 0) + r.valor) * 100) / 100
    const rate = (n: number) => (leads ? (100 * n) / leads : null)
    const missing = rows.filter((r) => r.vendas && !r.receita).length
    const unobserved = rows.filter((r) => r.semAtendimento === null).length
    return {
        leads,
        vendas,
        qualificados: coverage.qualificados ? count("qualificados") : null,
        demonstracoes: coverage.demonstracoes ? count("demonstracoes") : null,
        semAtendimento: coverage.atendimento && (!leads || unobserved < leads) ? count("semAtendimento") : null,
        semVisibilidade: unobserved,
        desconhecida: rate(count("desconhecida")),
        conversao: rate(vendas),
        ...(coverage.valores ? { receita: missing && missing === vendas ? null : receita, receitaParcial: !!missing } : {}),
    }
}
export function group<T>(items: T[], key: (item: T) => string) {
    const groups = new Map<string, T[]>()
    for (const item of items) {
        const id = key(item)
        const list = groups.get(id) ?? []
        list.push(item)
        groups.set(id, list)
    }
    return groups
}
