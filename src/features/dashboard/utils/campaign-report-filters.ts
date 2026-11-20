import type { ReportFilterOption, ReportFilterOptions, ReportFilters } from "../types"

/**
 * Filtros do relatório por campanha e da tela de clientes da campanha (regional → filial →
 * vendedor). As opções saem das linhas que JÁ estão no escopo do usuário, então um filtro só
 * restringe: valor fora das opções (ex.: editado na URL) é descartado.
 */

/** Valor "Sem regional" / "Sem responsável" nos filtros. */
export const NONE = "sem"

export interface FilterableRow {
    filialId: string | null
    regionalId: string | null
    vendedorId: string | null
}

const keyOf = (value: string | null) => value ?? NONE
const allows = (selected: readonly string[], value: string | null) => selected.length === 0 || selected.includes(keyOf(value))

export function matchesFilters(row: FilterableRow, filters: ReportFilters, { ignoreSeller = false } = {}): boolean {
    return allows(filters.regional, row.regionalId) && allows(filters.filial, row.filialId) && (ignoreSeller || allows(filters.vendedor, row.vendedorId))
}

interface Directory {
    branches: Map<string, { nome: string; cidade: string; uf: string; regionalId: string | null }>
    regions: Map<string, string>
    sellers: Map<string, string>
}

const byName = (a: ReportFilterOption, b: ReportFilterOption) => {
    if (a.id === NONE) return 1
    if (b.id === NONE) return -1
    return a.nome.localeCompare(b.nome, "pt-BR")
}

export function branchLabel(branch: { nome: string; cidade: string; uf: string } | undefined): string {
    if (!branch) return "Filial removida"
    return branch.cidade ? `${branch.cidade}${branch.uf ? ` (${branch.uf})` : ""}` : branch.nome
}

/**
 * Opções encadeadas: filiais dentro das regionais escolhidas; vendedores dentro das regionais e
 * filiais escolhidas. Recebe as linhas do escopo (antes dos filtros).
 */
export function filterOptions(rows: readonly FilterableRow[], filters: ReportFilters, directory: Directory, sellerFilter: boolean): ReportFilterOptions {
    const regionais = new Map<string, ReportFilterOption>()
    const filiais = new Map<string, ReportFilterOption>()
    const vendedores = new Map<string, ReportFilterOption>()
    for (const row of rows) {
        const regional = keyOf(row.regionalId)
        regionais.set(regional, { id: regional, nome: row.regionalId ? (directory.regions.get(row.regionalId) ?? "Regional removida") : "Sem regional" })
        if (!allows(filters.regional, row.regionalId)) continue
        if (row.filialId) filiais.set(row.filialId, { id: row.filialId, nome: branchLabel(directory.branches.get(row.filialId)), regionalId: row.regionalId })
        if (!allows(filters.filial, row.filialId)) continue
        const seller = keyOf(row.vendedorId)
        vendedores.set(seller, { id: seller, nome: row.vendedorId ? (directory.sellers.get(row.vendedorId) ?? "Vendedor sem acesso") : "Sem responsável" })
    }
    return {
        regionais: [...regionais.values()].sort(byName),
        filiais: [...filiais.values()].sort(byName),
        vendedores: sellerFilter ? [...vendedores.values()].sort(byName) : [],
        vendedorVisivel: sellerFilter,
    }
}

/** Mantém só os valores que existem nas opções (encadeadas) e que o papel pode usar. */
export function sanitizeFilters(filters: ReportFilters, rows: readonly FilterableRow[], directory: Directory, sellerFilter: boolean): { filtros: ReportFilters; opcoes: ReportFilterOptions } {
    const regionalIds = new Set(filterOptions(rows, { regional: [], filial: [], vendedor: [] }, directory, sellerFilter).regionais.map((option) => option.id))
    const regional = filters.regional.filter((id) => regionalIds.has(id))
    const branchIds = new Set(filterOptions(rows, { regional, filial: [], vendedor: [] }, directory, sellerFilter).filiais.map((option) => option.id))
    const filial = filters.filial.filter((id) => branchIds.has(id))
    const opcoes = filterOptions(rows, { regional, filial, vendedor: [] }, directory, sellerFilter)
    const sellerIds = new Set(opcoes.vendedores.map((option) => option.id))
    const vendedor = sellerFilter ? filters.vendedor.filter((id) => sellerIds.has(id)) : []
    return { filtros: { regional, filial, vendedor }, opcoes }
}
