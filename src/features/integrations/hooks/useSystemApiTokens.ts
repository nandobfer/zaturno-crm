"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { invalidateCompanySourceCaches } from "@/features/settings/hooks/useDataSources"
import type { SystemApiTokenInput, SystemApiTokenUpdate } from "@/features/data-sources/schemas"
import type { SystemApiTokenDto, SystemApiTokensDto } from "@/features/data-sources/types"

/** Tokens do sistema da API de entrada (Administração › Integrações › API do CRM). */

const BASE = "/integrations/crm_api/tokens"
export const systemApiTokensKey = ["integrations", "crm_api", "tokens"] as const

export function useSystemApiTokens(enabled = true) {
    return useQuery({ queryKey: systemApiTokensKey, enabled, queryFn: async () => unwrapApi((await api.get<ApiResponse<SystemApiTokensDto>>(BASE)).data) })
}

export function useCreateSystemApiToken() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: SystemApiTokenInput) => unwrapApi((await api.post<ApiResponse<{ token: string; item: SystemApiTokenDto }>>(BASE, input)).data),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: systemApiTokensKey })
            invalidateCompanySourceCaches(queryClient)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível gerar o token")),
    })
}

export function useUpdateSystemApiToken() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ id, input }: { id: string; input: SystemApiTokenUpdate }) => unwrapApi((await api.patch<ApiResponse<SystemApiTokenDto>>(`${BASE}/${id}`, input)).data),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: systemApiTokensKey })
            invalidateCompanySourceCaches(queryClient)
            toast.success("Token atualizado")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar o token")),
    })
}

export function useRevokeSystemApiToken() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => unwrapApi((await api.delete<ApiResponse<{ revogado: boolean }>>(`${BASE}/${id}`)).data),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: systemApiTokensKey })
            invalidateCompanySourceCaches(queryClient)
            toast.success("Token revogado")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível revogar o token")),
    })
}
