"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { PersonalTokenInput } from "@/features/mcp/schemas"
import type { CreatedPersonalApiToken, PersonalApiTokenDto } from "@/features/mcp/types"

/** Tokens pessoais do MCP de quem está logado (Meu perfil › Acesso por agentes, ZC-19). Dado pessoal: sem Pusher. */
export const personalTokensKey = ["users", "me", "api-tokens"] as const

export function usePersonalApiTokens(enabled = true) {
    return useQuery({
        queryKey: personalTokensKey,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PersonalApiTokenDto[]>>("/users/me/api-tokens")).data),
        enabled,
    })
}

export function useCreatePersonalApiToken() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: PersonalTokenInput) => unwrapApi((await api.post<ApiResponse<CreatedPersonalApiToken>>("/users/me/api-tokens", input)).data),
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: personalTokensKey }),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível gerar o token.")),
    })
}

/** Revogação com resposta otimista (a linha some) e reversão se falhar. */
export function useRevokePersonalApiToken() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (tokenId: string) => unwrapApi((await api.delete<ApiResponse<{ revogado: boolean }>>(`/users/me/api-tokens/${tokenId}`)).data),
        onMutate: async (tokenId) => {
            await queryClient.cancelQueries({ queryKey: personalTokensKey })
            const previous = queryClient.getQueryData<PersonalApiTokenDto[]>(personalTokensKey)
            if (previous) queryClient.setQueryData<PersonalApiTokenDto[]>(personalTokensKey, previous.filter((token) => token.id !== tokenId))
            return { previous }
        },
        onError: (error, _id, context) => {
            if (context?.previous) queryClient.setQueryData(personalTokensKey, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível revogar o token."))
        },
        onSuccess: () => toast.success("Token revogado. Ele deixou de funcionar."),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: personalTokensKey }),
    })
}
