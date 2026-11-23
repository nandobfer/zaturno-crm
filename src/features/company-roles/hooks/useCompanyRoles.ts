"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import api from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { companyUserKeys } from "@/features/company-users/hooks/useCompanyUsers"
import type { CompanyRoleFormData, CompanyRoleUpdateData } from "../schemas"
import type { CompanyRoleDto, CompanyRolesListDto } from "../types"

export const companyRoleKeys = {
    all: (slug: string) => ["company-roles", slug] as const,
    list: (slug: string, params?: CompanyRolesParams) => ["company-roles", slug, "list", params ?? {}] as const,
    detail: (slug: string, id: string) => ["company-roles", slug, "detail", id] as const,
}

export interface CompanyRolesParams {
    search?: string
    ativo?: boolean
}

export function unwrap<T>(data: ApiResponse<T>): T {
    if (data.data === undefined) throw new Error(data.error ?? "Resposta inválida")
    return data.data
}

/**
 * Perfis da empresa (ZC-26): lista e mutações. Como em `useRoles`, o hook não mostra toast — a mensagem é do
 * componente, que sabe o contexto. Mudar perfis afeta também as opções de Usuários da empresa e o usuário logado.
 */
export function useCompanyRoles(params?: CompanyRolesParams) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const invalidate = () => {
        void queryClient.invalidateQueries({ queryKey: companyRoleKeys.all(slug) })
        void queryClient.invalidateQueries({ queryKey: companyUserKeys.all(slug) })
        void queryClient.invalidateQueries({ queryKey: ["current-user"] })
    }

    const query = useQuery({
        queryKey: companyRoleKeys.list(slug, params),
        queryFn: async () => unwrap((await api.get<ApiResponse<CompanyRolesListDto>>(`/${slug}/roles`, { params })).data),
        enabled: Boolean(slug),
        placeholderData: (previous) => previous,
    })

    const createRole = useMutation({
        mutationFn: async (data: CompanyRoleFormData) => unwrap((await api.post<ApiResponse<CompanyRoleDto>>(`/${slug}/roles`, data)).data),
        onSuccess: invalidate,
    })
    const updateRole = useMutation({
        mutationFn: async ({ id, data }: { id: string; data: CompanyRoleUpdateData }) => unwrap((await api.patch<ApiResponse<CompanyRoleDto>>(`/${slug}/roles/${id}`, data)).data),
        onSuccess: invalidate,
    })
    const deleteRole = useMutation({
        mutationFn: async (id: string) => unwrap((await api.delete<ApiResponse<{ id: string }>>(`/${slug}/roles/${id}`)).data),
        onSuccess: invalidate,
    })
    const restoreRole = useMutation({
        mutationFn: async (id: string) => unwrap((await api.post<ApiResponse<CompanyRoleDto>>(`/${slug}/roles/${id}/restore`)).data),
        onSuccess: invalidate,
    })
    // A ordem é a hierarquia: muda quem pode conceder o quê.
    const reorderRoles = useMutation({
        mutationFn: async (ordem: string[]) => unwrap((await api.put<ApiResponse<{ alterados: number }>>(`/${slug}/roles/reorder`, { ordem })).data),
        onSuccess: invalidate,
    })

    return {
        roles: query.data?.roles,
        total: query.data?.total,
        isLoading: query.isLoading,
        error: query.error,
        refetch: query.refetch,
        createRole,
        updateRole,
        deleteRole,
        restoreRole,
        reorderRoles,
    }
}
