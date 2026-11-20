import type { AccessOptionsDto, CourseAccessDto, CourseAccessExceptionDto } from "../types"

/** Regras puras da grade de acesso (empresa × perfil) da aba Acesso do curso. */

type Company = AccessOptionsDto["companies"][number]
type Role = AccessOptionsDto["roles"][number]

/**
 * Estado de um quadrado:
 * - `granted`: a pessoa vê o curso (empresa e perfil liberados, par fora das exceções);
 * - `blocked`: empresa e perfil liberados, mas este perfil está bloqueado nesta empresa (exceção);
 * - `off`: empresa ou perfil não liberado (ou perfil inativo): não há o que escolher no quadrado.
 */
export type CellState = "granted" | "blocked" | "off"

/** Colunas da grade: todos os perfis, menos o Administrador (ele sempre vê e fica só na legenda). */
export function matrixRoles(roles: ReadonlyArray<Role>): Role[] {
    return roles.filter((role) => !role.isAdmin)
}

/** Perfis que "Marcar todos os perfis" libera: os ativos, fora o Administrador (mesmo critério do servidor). */
export function activeRoleIds(roles: ReadonlyArray<Role>): string[] {
    return matrixRoles(roles)
        .filter((role) => role.ativo)
        .map((role) => role.id)
}

/** A empresa está liberada: "Todas as empresas" ligada ou o id marcado. */
export function companyMarked(access: CourseAccessDto, companyId: string): boolean {
    return access.todas || access.ids.includes(companyId)
}

export function roleMarked(selected: ReadonlyArray<string>, roleId: string): boolean {
    return selected.includes(roleId)
}

export function isBlocked(excecoes: ReadonlyArray<CourseAccessExceptionDto>, companyId: string, roleId: string): boolean {
    return excecoes.some((item) => item.empresaId === companyId && item.perfilId === roleId)
}

/**
 * Perfil inativo e empresa inativa nunca dão acesso (o aluno só é considerado nas empresas ativas e nos perfis ativos, como em
 * `canSeeCourse`), então o quadrado deles não tem o que escolher.
 */
export function cellState(access: CourseAccessDto, selected: ReadonlyArray<string>, excecoes: ReadonlyArray<CourseAccessExceptionDto>, company: Company, role: Role): CellState {
    if (!role.ativo || !company.ativa || !companyMarked(access, company.id) || !roleMarked(selected, role.id)) return "off"
    return isBlocked(excecoes, company.id, role.id) ? "blocked" : "granted"
}

/** Quadrado preenchido: a pessoa vê o curso. */
export function cellFilled(access: CourseAccessDto, selected: ReadonlyArray<string>, excecoes: ReadonlyArray<CourseAccessExceptionDto>, company: Company, role: Role): boolean {
    return cellState(access, selected, excecoes, company, role) === "granted"
}

/**
 * "N de M combinações": quadrados preenchidos sobre o total de empresas × perfis da grade. `blocked` conta os quadrados
 * bloqueados por exceção (exceção de empresa ou perfil não liberado não aparece na grade, então não entra).
 */
export function combinationCounts(
    companies: ReadonlyArray<Company>,
    roles: ReadonlyArray<Role>,
    access: CourseAccessDto,
    selected: ReadonlyArray<string>,
    excecoes: ReadonlyArray<CourseAccessExceptionDto> = [],
): { granted: number; blocked: number; total: number } {
    const columns = matrixRoles(roles)
    let granted = 0
    let blocked = 0
    for (const company of companies) {
        for (const role of columns) {
            const state = cellState(access, selected, excecoes, company, role)
            if (state === "granted") granted += 1
            else if (state === "blocked") blocked += 1
        }
    }
    return { granted, blocked, total: companies.length * columns.length }
}

/** Estado do botão "todos os perfis": vale para os perfis ATIVOS (fora o Administrador). */
export function allRolesState(roles: ReadonlyArray<Role>, selected: ReadonlyArray<string>): "all" | "some" | "none" {
    const eligible = matrixRoles(roles).filter((role) => role.ativo)
    if (eligible.length > 0 && eligible.every((role) => selected.includes(role.id))) return "all"
    return matrixRoles(roles).some((role) => selected.includes(role.id)) ? "some" : "none"
}

/** Texto para leitor de tela de uma empresa: com quais perfis a pessoa vê o curso e quais estão bloqueados nela. */
export function companyReading(access: CourseAccessDto, selected: ReadonlyArray<string>, excecoes: ReadonlyArray<CourseAccessExceptionDto>, company: Company, roles: ReadonlyArray<Role>): string {
    if (!companyMarked(access, company.id)) return "Empresa não liberada."
    if (!company.ativa) return "Liberada, mas a empresa está inativa: ninguém vê o curso por ela."
    const columns = matrixRoles(roles)
    const names = (state: CellState) => columns.filter((role) => cellState(access, selected, excecoes, company, role) === state).map((role) => role.nome)
    const granted = names("granted")
    const blocked = names("blocked")
    if (granted.length === 0 && blocked.length === 0) return "Liberada, mas nenhum perfil ativo está liberado."
    const parts = [granted.length > 0 ? `Vê o curso com os perfis: ${granted.join(", ")}.` : "Nenhum perfil vê o curso nesta empresa."]
    if (blocked.length > 0) parts.push(`Bloqueado nesta empresa: ${blocked.join(", ")}.`)
    return parts.join(" ")
}
