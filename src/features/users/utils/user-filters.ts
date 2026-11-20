import Fuse from "fuse.js"
import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import type { AdminUserDto } from "../services/user-admin-service"

export const USER_STATUS = ["ativo", "inativo"] as const
export type UserStatus = (typeof USER_STATUS)[number]

export interface UserFiltersValues {
    search: string
    perfis: string[]
    empresas: string[]
    status: UserStatus[]
}

export const DEFAULT_USER_FILTERS: UserFiltersValues = { search: "", perfis: [], empresas: [], status: [] }

export const USER_FILTER_SCHEMA: UrlFilterSchema<UserFiltersValues> = {
    search: urlFilterCodecs.string(),
    perfis: urlFilterCodecs.strings(),
    empresas: urlFilterCodecs.strings(),
    status: urlFilterCodecs.strings(USER_STATUS),
}

export function userStatus(user: Pick<AdminUserDto, "ativo">): UserStatus {
    return user.ativo ? "ativo" : "inativo"
}

/** Busca tolerante, sem diferenciar acento (nome/e-mail) + perfis, empresas e status (OR dentro de cada filtro, AND entre eles). */
export function filterUsers(users: readonly AdminUserDto[], filters: UserFiltersValues): AdminUserDto[] {
    const term = filters.search.trim()
    const base = term ? new Fuse(users, { keys: ["nome", "email"], threshold: 0.35, ignoreDiacritics: true }).search(term).map((r) => r.item) : [...users]
    return base.filter(
        (user) =>
            (filters.perfis.length === 0 || user.cargos.some((cargo) => filters.perfis.includes(cargo.id))) &&
            (filters.empresas.length === 0 || user.empresas.some((link) => filters.empresas.includes(link.companyId))) &&
            (filters.status.length === 0 || filters.status.includes(userStatus(user))),
    )
}

/** Perfis presentes na lista (opções do filtro), sem depender de `users.edit`. */
export function profileOptions(users: readonly AdminUserDto[]) {
    const map = new Map<string, string>()
    for (const user of users) for (const cargo of user.cargos) map.set(cargo.id, cargo.nome)
    return [...map].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
}
