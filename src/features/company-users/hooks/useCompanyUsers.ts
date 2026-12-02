"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import api, { apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { COMPANY_USERS_EVENT } from "../constants"
import type { CompanyUserCreateInput, CompanyUserLinkInput, CompanyUserLinkUpdate } from "../schemas"
import type { CompanyUserDto, CompanyUserLinkResult, CompanyUserLookupDto, CompanyUserOptionsDto, CompanyUserUnlinkResult, CreatedCompanyUserDto } from "../types"
import type { InviteResultDto } from "@/features/auth/services/account-invites"
import { inviteResultToast } from "@/features/users/utils/invite-feedback"

export const companyUserKeys = {
    all: (slug: string) => ["company-users", slug] as const,
    list: (slug: string) => ["company-users", slug, "list"] as const,
    options: (slug: string) => ["company-users", slug, "options"] as const,
}

function unwrap<T>(data: ApiResponse<T>): T {
    if (data.data === undefined) throw new Error(data.error ?? "Resposta inválida")
    return data.data
}

export function useCompanyUsers() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: companyUserKeys.list(slug),
        queryFn: async () => unwrap((await api.get<ApiResponse<CompanyUserDto[]>>(`/${slug}/users`)).data),
        enabled: Boolean(slug),
    })
}

export function useCompanyUserOptions(enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: companyUserKeys.options(slug),
        queryFn: async () => unwrap((await api.get<ApiResponse<CompanyUserOptionsDto>>(`/${slug}/users/options`)).data),
        enabled: enabled && Boolean(slug),
    })
}

/** Busca por e-mail (mutation: roda só quando a pessoa pede "Continuar"). */
export function useLookupCompanyUser() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async (email: string) => unwrap((await api.get<ApiResponse<CompanyUserLookupDto>>(`/${slug}/users/lookup`, { params: { email } })).data),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível verificar o e-mail")),
    })
}

function useInvalidateList() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return () => void queryClient.invalidateQueries({ queryKey: companyUserKeys.list(slug) })
}

export function useLinkCompanyUser() {
    const slug = useCompanySlug()
    const invalidate = useInvalidateList()
    return useMutation({
        mutationFn: async (input: CompanyUserLinkInput) => unwrap((await api.post<ApiResponse<CompanyUserLinkResult>>(`/${slug}/users/links`, input)).data),
        onSuccess: (result) =>
            void toast.success(result.status === "linked" ? `${result.user.nome} agora acessa esta empresa` : `${result.user.nome} já estava vinculado a esta empresa`),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível vincular o usuário")),
        onSettled: invalidate,
    })
}

export function useCreateCompanyUser() {
    const slug = useCompanySlug()
    const invalidate = useInvalidateList()
    return useMutation({
        mutationFn: async (input: CompanyUserCreateInput) => unwrap((await api.post<ApiResponse<CreatedCompanyUserDto>>(`/${slug}/users`, input)).data),
        onSuccess: (user) => {
            if (user.convite) inviteResultToast(user.convite, `${user.nome} cadastrado nesta empresa e convite enviado`, `${user.nome} cadastrado, mas o convite não foi enviado`)
            else toast.success(`${user.nome} cadastrado nesta empresa`)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível cadastrar o usuário")),
        onSettled: invalidate,
    })
}

/** Reenviar o convite de quem ainda não definiu a senha (ZC-82): toast com o resultado do envio. */
export function useResendCompanyUserInvite() {
    const slug = useCompanySlug()
    const invalidate = useInvalidateList()
    return useMutation({
        mutationFn: async (id: string) => unwrap((await api.post<ApiResponse<InviteResultDto>>(`/${slug}/users/${id}/invite`)).data),
        onSuccess: (result) => inviteResultToast(result, "Convite reenviado"),
        onError: (error) => void toast.error(apiErrorMessage(error, "Não foi possível reenviar o convite")),
        onSettled: invalidate,
    })
}

export function useUpdateCompanyLink(id: string | null) {
    const slug = useCompanySlug()
    const invalidate = useInvalidateList()
    return useMutation({
        mutationFn: async (input: CompanyUserLinkUpdate) => unwrap((await api.patch<ApiResponse<CompanyUserDto>>(`/${slug}/users/${id}`, input)).data),
        onSuccess: () => void toast.success("Vínculo atualizado"),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar o vínculo")),
        onSettled: invalidate,
    })
}

/** Remover o vínculo com resposta otimista: a linha sai na hora e volta com toast se o servidor recusar. */
export function useUnlinkCompanyUser() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = companyUserKeys.list(slug)
    return useMutation({
        mutationFn: async (id: string) => unwrap((await api.delete<ApiResponse<CompanyUserUnlinkResult>>(`/${slug}/users/${id}`)).data),
        onMutate: async (id) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<CompanyUserDto[]>(key)
            queryClient.setQueryData<CompanyUserDto[]>(key, (list = []) => list.filter((user) => user.id !== id))
            return { previous }
        },
        onError: (error, _id, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível remover o vínculo"))
        },
        onSuccess: (result) =>
            void (result.continuaComAcesso
                ? toast.warning("Vínculo removido, mas o perfil global ainda dá acesso a todas as empresas")
                : toast.success("Vínculo removido")),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
    })
}

/** Tempo real: outra pessoa vinculou, editou ou removeu alguém → a lista refaz. */
export function useCompanyUsersRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({ [COMPANY_USERS_EVENT]: () => void queryClient.invalidateQueries({ queryKey: companyUserKeys.list(slug) }) })
}
