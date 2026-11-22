import Fuse from "fuse.js"
import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import type { CompanyUserDto } from "../types"

export interface CompanyUserFilters {
    search: string
}

export const DEFAULT_COMPANY_USER_FILTERS: CompanyUserFilters = { search: "" }

export const COMPANY_USER_FILTER_SCHEMA: UrlFilterSchema<CompanyUserFilters> = { search: urlFilterCodecs.string() }

/** Busca tolerante por nome ou e-mail, sem diferenciar acento. */
export function filterCompanyUsers(users: readonly CompanyUserDto[], filters: CompanyUserFilters): CompanyUserDto[] {
    const term = filters.search.trim()
    if (!term) return [...users]
    return new Fuse(users, { keys: ["nome", "email"], threshold: 0.35, ignoreDiacritics: true }).search(term).map((result) => result.item)
}

/** Motivo de a ação não estar disponível para a linha, ou `undefined` quando está. */
export function rowBlockReason(user: Pick<CompanyUserDto, "id" | "gerenciavel">, currentUserId: string | null): string | undefined {
    if (user.id === currentUserId) return "Você não pode alterar o próprio vínculo com a empresa."
    if (!user.gerenciavel) return "Este usuário está acima do seu perfil."
    return undefined
}
