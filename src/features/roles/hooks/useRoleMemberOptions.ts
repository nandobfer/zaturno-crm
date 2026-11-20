"use client"

import { useMemo } from "react"
import { useAdminUsers } from "@/features/users/hooks/useUsersAdmin"
import type { RoleMemberOption } from "../types"

/**
 * Usuários oferecidos na aba Membros, e quem já é membro do perfil (copiado do Smart Desk).
 *
 * A associação sai da atribuição de cada usuário (`GET /api/users` → `cargos`), a mesma query da
 * tela de Usuários: uma única fonte da verdade e nenhuma requisição extra.
 */
export function useRoleMemberOptions(roleId?: string) {
    const { data, isLoading } = useAdminUsers()

    const ativos = useMemo(() => (data ?? []).filter((user) => user.ativo), [data])

    const usuarios = useMemo<RoleMemberOption[]>(
        () => ativos.map((user) => ({ _id: user.id, nome: user.nome, email: user.email, ativo: user.ativo, empresas: user.empresas })),
        [ativos],
    )

    const membrosAtuais = useMemo(() => {
        if (!roleId) return []
        return ativos.filter((user) => user.cargos.some((cargo) => cargo.id === roleId)).map((user) => user.id)
    }, [ativos, roleId])

    return { usuarios, membrosAtuais, isLoading }
}
