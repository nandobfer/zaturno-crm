import Fuse from "fuse.js"
import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"

export const COMPANY_STATUS = ["ativa", "inativa"] as const
export type CompanyStatus = (typeof COMPANY_STATUS)[number]

export interface CompanyFiltersValues {
    search: string
    status: CompanyStatus[]
    /** Ids dos planos em vigor (ZC-12); vazio = todos. */
    plano: string[]
}

export const DEFAULT_COMPANY_FILTERS: CompanyFiltersValues = { search: "", status: [], plano: [] }

export const COMPANY_FILTER_SCHEMA: UrlFilterSchema<CompanyFiltersValues> = {
    search: urlFilterCodecs.string(),
    status: urlFilterCodecs.strings(COMPANY_STATUS),
    plano: urlFilterCodecs.strings(),
}

interface Filterable {
    nome: string
    slug: string
    ativa: boolean
    plano?: { id: string; nome: string } | null
}

/** Busca tolerante, sem diferenciar acento (nome/identificador) + status + plano em vigor (ZC-12). */
export function filterCompanies<T extends Filterable>(companies: readonly T[], filters: CompanyFiltersValues): T[] {
    const term = filters.search.trim()
    const base = term ? new Fuse(companies, { keys: ["nome", "slug"], threshold: 0.35, ignoreDiacritics: true }).search(term).map((r) => r.item) : [...companies]
    return base.filter(
        (company) =>
            (filters.status.length === 0 || filters.status.includes(company.ativa ? "ativa" : "inativa")) &&
            (filters.plano.length === 0 || (company.plano ? filters.plano.includes(company.plano.id) : false)),
    )
}

/** Opções do filtro de plano: os planos em vigor nas empresas listadas, sem repetir, em ordem alfabética. */
export function planFilterOptions(companies: readonly Pick<Filterable, "plano">[]): { value: string; label: string }[] {
    const byId = new Map<string, string>()
    for (const company of companies) if (company.plano && !byId.has(company.plano.id)) byId.set(company.plano.id, company.plano.nome)
    return [...byId].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
}
