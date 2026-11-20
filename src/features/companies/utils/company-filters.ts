import Fuse from "fuse.js"
import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import type { CompanyDto } from "../types"

export const COMPANY_STATUS = ["ativa", "inativa"] as const
export type CompanyStatus = (typeof COMPANY_STATUS)[number]

export interface CompanyFiltersValues {
    search: string
    status: CompanyStatus[]
}

export const DEFAULT_COMPANY_FILTERS: CompanyFiltersValues = { search: "", status: [] }

export const COMPANY_FILTER_SCHEMA: UrlFilterSchema<CompanyFiltersValues> = {
    search: urlFilterCodecs.string(),
    status: urlFilterCodecs.strings(COMPANY_STATUS),
}

/** Busca tolerante, sem diferenciar acento (nome/identificador) + status. */
export function filterCompanies(companies: readonly CompanyDto[], filters: CompanyFiltersValues): CompanyDto[] {
    const term = filters.search.trim()
    const base = term ? new Fuse(companies, { keys: ["nome", "slug"], threshold: 0.35, ignoreDiacritics: true }).search(term).map((r) => r.item) : [...companies]
    return base.filter((company) => filters.status.length === 0 || filters.status.includes(company.ativa ? "ativa" : "inativa"))
}
