"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import api from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { GetRolesParams, GetRolesResponse, IRole } from "../types"
import type { RoleFormData, RoleUpdateData } from "../schemas/role.schema"

const ROLES_QUERY_KEY = "roles"
const STALE_TIME = 3 * 60 * 1000 // 3 minutos

/** Tudo que depende de perfis fora desta tela: lista de usuários, perfis atribuíveis e o usuário logado. */
const DEPENDENT_KEYS = [["admin-users"], ["assignable-roles"], ["current-user"]] as const

/** Resposta das gravações globais: `sincronizacao` só vem quando a cópia para os perfis das empresas falhou (ZC-26). */
type WithCompanySync<T> = T & { sincronizacao?: { falhas: number } }

/**
 * Única exceção ao "hook sem toast": a gravação global já valeu, mas a cópia para os perfis das empresas (ZC-26)
 * não — o aviso precisa sair em qualquer tela que salve um perfil global.
 */
function warnCompanySync(data: { sincronizacao?: { falhas: number } } | undefined) {
    const falhas = data?.sincronizacao?.falhas ?? 0
    if (falhas > 0) {
        toast.warning("Perfil salvo, mas os perfis de algumas empresas não foram atualizados. Salve de novo para tentar outra vez.")
    }
}

function unwrap<T>(data: ApiResponse<T>): T {
    if (data.data === undefined) throw new Error(data.error ?? "Resposta inválida")
    return data.data
}

async function fetchRoles(params?: GetRolesParams) {
    return unwrap((await api.get<ApiResponse<GetRolesResponse>>("/roles", { params })).data)
}

async function fetchRole(id: string) {
    return unwrap((await api.get<ApiResponse<IRole>>(`/roles/${id}`)).data)
}

async function createRole(roleData: RoleFormData) {
    return unwrap((await api.post<ApiResponse<WithCompanySync<IRole>>>("/roles", roleData)).data)
}

async function updateRole({ id, data: roleData }: { id: string; data: RoleUpdateData }) {
    return unwrap((await api.put<ApiResponse<WithCompanySync<IRole>>>(`/roles/${id}`, roleData)).data)
}

async function deleteRole(id: string) {
    return unwrap((await api.delete<ApiResponse<WithCompanySync<{ id: string }>>>(`/roles/${id}`)).data)
}

async function updateRoleMembers({ id, membros }: { id: string; membros: string[] }) {
    return unwrap((await api.put<ApiResponse<{ adicionados: number; removidos: number; total: number }>>(`/roles/${id}/members`, { membros })).data)
}

async function reorderRoles(ordem: string[]) {
    return unwrap((await api.put<ApiResponse<{ alterados: number }>>("/roles/reorder", { ordem })).data)
}

/**
 * Perfis: listagem e mutações (copiado do Smart Desk). O hook não mostra toast nem trata erro —
 * a mensagem é do componente, que sabe o contexto.
 */
export function useRoles(params?: GetRolesParams) {
    const queryClient = useQueryClient()
    const invalidateDependents = () => DEPENDENT_KEYS.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }))

    const query = useQuery({
        queryKey: [ROLES_QUERY_KEY, "list", params],
        queryFn: () => fetchRoles(params),
        placeholderData: (previousData) => previousData,
        staleTime: STALE_TIME,
    })

    const createRoleMutation = useMutation({
        mutationFn: createRole,
        onSuccess: (data) => {
            warnCompanySync(data)
            void queryClient.invalidateQueries({ queryKey: [ROLES_QUERY_KEY] })
            invalidateDependents()
        },
    })

    const updateRoleMutation = useMutation({
        mutationFn: updateRole,
        onSuccess: (data, variables) => {
            warnCompanySync(data)
            void queryClient.invalidateQueries({ queryKey: [ROLES_QUERY_KEY] })
            void queryClient.invalidateQueries({ queryKey: [ROLES_QUERY_KEY, "detail", variables.id] })
            invalidateDependents()
        },
    })

    const deleteRoleMutation = useMutation({
        mutationFn: deleteRole,
        onSuccess: (data) => {
            warnCompanySync(data)
            void queryClient.invalidateQueries({ queryKey: [ROLES_QUERY_KEY] })
            invalidateDependents()
        },
    })

    // Mudar os membros altera a atribuição (`users.atribuicao`) dos usuários: a lista de usuários também.
    const updateMembersMutation = useMutation({
        mutationFn: updateRoleMembers,
        onSuccess: (_data, variables) => {
            void queryClient.invalidateQueries({ queryKey: [ROLES_QUERY_KEY] })
            void queryClient.invalidateQueries({ queryKey: [ROLES_QUERY_KEY, "detail", variables.id] })
            invalidateDependents()
        },
    })

    // Reordenar muda a hierarquia, e a hierarquia decide quem pode conceder qual perfil.
    const reorderRolesMutation = useMutation({
        mutationFn: reorderRoles,
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [ROLES_QUERY_KEY] })
            invalidateDependents()
        },
    })

    return {
        data: query.data,
        roles: query.data?.roles,
        total: query.data?.total,
        page: query.data?.page,
        totalPages: query.data?.totalPages,
        isLoading: query.isLoading,
        isError: query.isError,
        error: query.error,

        createRole: createRoleMutation,
        updateRole: updateRoleMutation,
        deleteRole: deleteRoleMutation,
        updateMembers: updateMembersMutation,
        reorderRoles: reorderRolesMutation,

        refetch: query.refetch,
    }
}

export function useRole(id: string | undefined) {
    return useQuery({
        queryKey: [ROLES_QUERY_KEY, "detail", id],
        queryFn: () => fetchRole(id!),
        enabled: !!id,
        staleTime: STALE_TIME,
    })
}
