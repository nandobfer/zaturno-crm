import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { SCOPE_NAMES, scopes } from "@/lib/permissions/scopes"

/** Opção do filtro "Escopos" para perfis que não restringem nenhum escopo. */
export const NO_SCOPE_FILTER = "nenhum" as const

export const ROLE_STATUS = ["ativo", "inativo"] as const
export type RoleStatus = (typeof ROLE_STATUS)[number]

const SCOPE_FILTER_VALUES = [...SCOPE_NAMES, NO_SCOPE_FILTER] as const
export type RoleScopeFilter = (typeof SCOPE_FILTER_VALUES)[number]

export interface RoleFiltersValues {
    search: string
    status: RoleStatus[]
    escopos: RoleScopeFilter[]
}

export const DEFAULT_ROLE_FILTERS: RoleFiltersValues = { search: "", status: [], escopos: [] }

export const ROLE_FILTER_SCHEMA: UrlFilterSchema<RoleFiltersValues> = {
    search: urlFilterCodecs.string(),
    status: urlFilterCodecs.strings(ROLE_STATUS),
    escopos: urlFilterCodecs.strings(SCOPE_FILTER_VALUES),
}

/** Opções do filtro, na ordem de `scopes.ts`, com "Sem restrição" no fim. */
export const SCOPE_FILTER_OPTIONS: { value: RoleScopeFilter; label: string }[] = [
    ...SCOPE_NAMES.map((name) => ({ value: name, label: scopes.defs[name].label })),
    { value: NO_SCOPE_FILTER, label: "Sem restrição" },
]

/**
 * Filtro de escopos (local; busca e status vão para a API): o perfil entra se restringir QUALQUER
 * escopo marcado (OR, como os demais filtros de lista), ou se não restringir nenhum e
 * "Sem restrição" estiver marcado.
 */
export function filterRolesByScope<T extends { escopos?: readonly string[] }>(roles: readonly T[], selected: readonly string[]): T[] {
    if (selected.length === 0) return [...roles]
    return roles.filter((role) => {
        const escopos = role.escopos ?? []
        if (escopos.length === 0) return selected.includes(NO_SCOPE_FILTER)
        return escopos.some((name) => selected.includes(name))
    })
}
