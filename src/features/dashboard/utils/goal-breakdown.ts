import type { GoalBreakdown, GoalBreakdownRow, ReportFilterOptions, ReportFilters } from "../types"
import { convertedInGoalPeriod } from "@/features/campaigns/utils/goal-progress"
import { branchLabel, matchesFilters, NONE, type FilterableRow } from "./campaign-report-filters"

/**
 * Detalhamento da meta financeira e da meta de conversão por filial e por vendedor (aba "Por
 * campanha"), sempre sobre a campanha INTEIRA — os filtros só destacam linhas e calculam o
 * "Filtro atual". Mesma regra de `goalActuals`:
 * - financeira: valor convertido (cotações aceitas) dos clientes convertidos até a data fim;
 * - conversão: clientes acionados e convertidos até a data fim (a taxa da linha é convertidos ÷
 *   acionados dela). A participação é sobre os convertidos, porque a % não se soma entre linhas.
 */

export type BreakdownMetric = "financeira" | "conversao"

export interface BreakdownRow extends FilterableRow {
    contatado: boolean
    convertido: boolean
    convertidoEm: Date | null
    valor: number
}

interface BreakdownOptions {
    periodoFim: Date | null
    filtros: ReportFilters
    opcoes: ReportFilterOptions
    branches: Map<string, { nome: string; cidade: string; uf: string }>
    sellers: Map<string, string>
    /** Por vendedor só com `dashboard.ranking` (mesma exceção controlada do ranking). */
    includeSellers: boolean
}

const share = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 1000) / 10 : null)
const round2 = (value: number) => Math.round(value * 100) / 100

/** Quanto a linha soma no realizado da meta (valor convertido ou 1 cliente convertido acionado). */
export function rowValue(row: BreakdownRow, metric: BreakdownMetric, periodoFim: Date | null): number {
    if (!row.convertido || !convertedInGoalPeriod(row, periodoFim)) return 0
    if (metric === "financeira") return row.valor
    return row.contatado ? 1 : 0
}

const hasFilter = (filtros: ReportFilters) => filtros.regional.length + filtros.filial.length + filtros.vendedor.length > 0

function group(rows: readonly BreakdownRow[], metric: BreakdownMetric, keyOf: (row: BreakdownRow) => string, labelOf: (key: string) => string, matched: Set<string>, periodoFim: Date | null, total: number): GoalBreakdownRow[] {
    const groups = new Map<string, { realizado: number; acionados: number }>()
    for (const row of rows) {
        const key = keyOf(row)
        const current = groups.get(key) ?? { realizado: 0, acionados: 0 }
        current.realizado += rowValue(row, metric, periodoFim)
        if (row.contatado) current.acionados += 1
        groups.set(key, current)
    }
    return [...groups]
        .filter(([key, item]) => item.realizado > 0 || matched.has(key))
        .map(([key, item]) => ({
            id: key,
            nome: labelOf(key),
            realizado: round2(item.realizado),
            taxa: metric === "conversao" ? share(item.realizado, item.acionados) : null,
            participacao: share(item.realizado, total),
            filtrada: matched.has(key),
        }))
        .sort((a, b) => b.realizado - a.realizado || a.nome.localeCompare(b.nome, "pt-BR"))
}

function filterLabel(filtros: ReportFilters, opcoes: ReportFilterOptions): string {
    const names = (ids: string[], options: ReportFilterOptions["filiais"]) => ids.map((id) => options.find((option) => option.id === id)?.nome ?? id).join(", ")
    if (filtros.vendedor.length) return names(filtros.vendedor, opcoes.vendedores)
    if (filtros.filial.length) return names(filtros.filial, opcoes.filiais)
    return names(filtros.regional, opcoes.regionais)
}

export function goalBreakdown(rows: readonly BreakdownRow[], metric: BreakdownMetric, options: BreakdownOptions): GoalBreakdown {
    const { periodoFim, filtros } = options
    const total = rows.reduce((sum, row) => sum + rowValue(row, metric, periodoFim), 0)
    const active = hasFilter(filtros)
    const filtered = active ? rows.filter((row) => matchesFilters(row, filtros)) : []
    const branchKey = (row: BreakdownRow) => row.filialId ?? NONE
    const sellerKey = (row: BreakdownRow) => row.vendedorId ?? NONE
    const filtradoValor = filtered.reduce((sum, row) => sum + rowValue(row, metric, periodoFim), 0)
    return {
        filiais: group(rows, metric, branchKey, (key) => (key === NONE ? "Sem filial" : branchLabel(options.branches.get(key))), new Set(filtered.map(branchKey)), periodoFim, total),
        vendedores: options.includeSellers
            ? group(rows, metric, sellerKey, (key) => (key === NONE ? "Sem responsável" : (options.sellers.get(key) ?? "Vendedor sem acesso")), new Set(filtered.map(sellerKey)), periodoFim, total)
            : null,
        filtro: active ? { rotulo: filterLabel(filtros, options.opcoes), realizado: round2(filtradoValor), participacao: share(filtradoValor, total) } : null,
    }
}
