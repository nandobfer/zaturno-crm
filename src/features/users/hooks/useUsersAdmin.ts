"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import api, { apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { UserCreateInput, UserUpdate } from "../schemas"
import type { AdminUserDto, AssignableRoleDto } from "../services/user-admin-service"

export type AssignableRole = AssignableRoleDto

export const adminUserKeys = { all: ["admin-users"] as const, roles: ["assignable-roles"] as const }
const keys = adminUserKeys

function unwrap<T>(data: ApiResponse<T>): T {
    if (data.data === undefined) throw new Error(data.error ?? "Resposta inválida")
    return data.data
}

export function useAdminUsers() {
    return useQuery({ queryKey: keys.all, queryFn: async () => unwrap((await api.get<ApiResponse<AdminUserDto[]>>("/users")).data) })
}

export function useAssignableRoles(enabled: boolean) {
    return useQuery({
        queryKey: keys.roles,
        queryFn: async () => unwrap((await api.get<ApiResponse<AssignableRole[]>>("/users/assignable-roles")).data),
        enabled,
    })
}

/** Salvar usuário com resposta otimista na lista (reverte e avisa em caso de falha). */
export function useSaveUser(id: string | null) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: UserCreateInput | UserUpdate): Promise<AdminUserDto> =>
            unwrap<AdminUserDto>(
                id
                    ? (await api.patch<ApiResponse<AdminUserDto>>(`/users/${id}`, input)).data
                    : (await api.post<ApiResponse<AdminUserDto>>("/users", input)).data,
            ),
        onMutate: async (input) => {
            if (!id) return { previous: undefined }
            await queryClient.cancelQueries({ queryKey: keys.all })
            const previous = queryClient.getQueryData<AdminUserDto[]>(keys.all)
            queryClient.setQueryData<AdminUserDto[]>(keys.all, (list = []) =>
                list.map((user) =>
                    user.id === id
                        ? { ...user, ...(input.nome !== undefined ? { nome: input.nome } : {}), ...(input.ativo !== undefined ? { ativo: input.ativo } : {}), ...(input.empresas ? { empresas: input.empresas.map((link) => ({ ...link, cargos: link.cargos ?? user.empresas.find((item) => item.companyId === link.companyId)?.cargos })) } : {}) }
                        : user,
                ),
            )
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(keys.all, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar o usuário"))
        },
        onSuccess: () => void toast.success(id ? "Usuário atualizado" : "Usuário cadastrado"),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: keys.all }),
    })
}

/**
 * Excluir usuário com resposta otimista: a linha sai da tabela na hora (animação de saída) e
 * volta com toast de erro se o servidor recusar.
 */
export function useDeleteUser() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => unwrap((await api.delete<ApiResponse<{ id: string }>>(`/users/${id}`)).data),
        onMutate: async (id) => {
            await queryClient.cancelQueries({ queryKey: keys.all })
            const previous = queryClient.getQueryData<AdminUserDto[]>(keys.all)
            queryClient.setQueryData<AdminUserDto[]>(keys.all, (list = []) => list.filter((user) => user.id !== id))
            return { previous }
        },
        onError: (error, _id, context) => {
            if (context?.previous) queryClient.setQueryData(keys.all, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível excluir o usuário"))
        },
        onSuccess: () => toast.success("Usuário excluído com sucesso"),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: keys.all }),
    })
}
