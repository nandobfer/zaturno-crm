"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import api, { apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { UserCreateInput, UserUpdate } from "../schemas"
import type { AdminUserDto, AssignableRoleDto, CreatedUserDto } from "../services/user-admin-service"
import type { InviteAvailabilityDto, InviteResultDto } from "@/features/auth/services/account-invites"
import { inviteResultToast } from "../utils/invite-feedback"

export type AssignableRole = AssignableRoleDto

export const adminUserKeys = { all: ["admin-users"] as const, roles: ["assignable-roles"] as const, invite: ["invite-availability"] as const }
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

/** O convite por e-mail pode sair agora (ZC-82)? Lido ao abrir o cadastro. */
export function useInviteAvailability(enabled: boolean) {
    return useQuery({
        queryKey: keys.invite,
        queryFn: async () => unwrap((await api.get<ApiResponse<InviteAvailabilityDto>>("/users/invite-availability")).data),
        enabled,
    })
}

/** Reenviar o convite de quem ainda não definiu a senha (ZC-82): toast com o resultado do envio. */
export function useResendUserInvite() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => unwrap((await api.post<ApiResponse<InviteResultDto>>(`/users/${id}/invite`)).data),
        onSuccess: (result) => inviteResultToast(result, "Convite reenviado"),
        onError: (error) => void toast.error(apiErrorMessage(error, "Não foi possível reenviar o convite")),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: keys.all }),
    })
}

/** Salvar usuário com resposta otimista na lista (reverte e avisa em caso de falha). */
export function useSaveUser(id: string | null) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: UserCreateInput | UserUpdate): Promise<AdminUserDto | CreatedUserDto> =>
            unwrap<AdminUserDto | CreatedUserDto>(
                id
                    ? (await api.patch<ApiResponse<AdminUserDto>>(`/users/${id}`, input)).data
                    : (await api.post<ApiResponse<CreatedUserDto>>("/users", input)).data,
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
        onSuccess: (saved) => {
            const convite = "convite" in saved ? saved.convite : null
            if (convite) inviteResultToast(convite, "Usuário cadastrado e convite enviado", "Usuário cadastrado, mas o convite não foi enviado")
            else toast.success(id ? "Usuário atualizado" : "Usuário cadastrado")
        },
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
