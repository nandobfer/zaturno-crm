"use client"

import { useMemo } from "react"
import { useRoles } from "./useRoles"
import type { IRole } from "../types"

/**
 * Todos os perfis e um índice por id, para quem precisa resolver ids em chips (copiado do Smart
 * Desk). Sem `{ ativo: true }`, de propósito: desativar um perfil não o tira de quem já é membro.
 */
export function useRoleMap() {
    const { roles, isLoading } = useRoles({})

    const todos = useMemo<IRole[]>(() => roles ?? [], [roles])
    const porId = useMemo(() => new Map(todos.map((role) => [role._id, role])), [todos])
    const ativos = useMemo(() => todos.filter((role) => role.ativo), [todos])

    return { todos, ativos, porId, isLoading }
}
