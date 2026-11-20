export interface RoleRef {
    id: string
    nome: string
    ativo: boolean
}

export function companiesSummary(access: { todas: boolean; ids: ReadonlyArray<string> }): string {
    if (access.todas) return "Todas as empresas"
    if (access.ids.length === 0) return "Nenhuma empresa"
    return access.ids.length === 1 ? "1 empresa" : `${access.ids.length} empresas`
}

/**
 * Resumo dos perfis: "Todos os perfis" quando todos os perfis ATIVOS (fora o Administrador, que sempre vê)
 * estão marcados; "Só administradores" com a lista vazia; senão até três nomes e "+N".
 */
export function rolesSummary(selectedIds: ReadonlyArray<string>, roles: ReadonlyArray<RoleRef>, adminRoleId?: string | null): string {
    const selected = new Set(selectedIds)
    const candidates = roles.filter((role) => role.ativo && role.id !== adminRoleId)
    if (selected.size === 0) return "Só administradores"
    if (candidates.length > 0 && candidates.every((role) => selected.has(role.id))) return "Todos os perfis"
    const names = roles.filter((role) => selected.has(role.id)).map((role) => role.nome)
    if (names.length === 0) return "Só administradores"
    const shown = names.slice(0, 3).join(", ")
    return names.length > 3 ? `${shown} +${names.length - 3}` : shown
}
