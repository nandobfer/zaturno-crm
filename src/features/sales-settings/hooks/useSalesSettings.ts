"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { SALES_SETTINGS_EVENT } from "../schemas"
import type { SalesSettingsDto } from "../types"
import { clientHistoryPreferenceKeys } from "./useClientHistoryPreference"

export const salesSettingsKeys = { all: (slug: string) => ["settings", slug, "sales-preferences"] as const }

const endpoint = (slug: string) => `/${slug}/settings/sales-preferences`

/** Padrão da empresa (Configurações › Vendas). */
export function useSalesSettings(enabled = true) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        [SALES_SETTINGS_EVENT]: () => {
            void queryClient.invalidateQueries({ queryKey: salesSettingsKeys.all(slug) })
        },
    })
    return useQuery({
        queryKey: salesSettingsKeys.all(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<SalesSettingsDto>>(endpoint(slug))).data),
        enabled: Boolean(slug) && enabled,
        retry: false,
    })
}

/** Grava o padrão com resposta otimista e reversão se falhar. */
export function useSaveSalesSettings() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = salesSettingsKeys.all(slug)
    return useMutation({
        mutationFn: async (exibirCanceladas: boolean) => unwrapApi((await api.put<ApiResponse<SalesSettingsDto>>(endpoint(slug), { exibirCanceladas })).data),
        onMutate: async (exibirCanceladas) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<SalesSettingsDto>(key)
            if (previous) queryClient.setQueryData<SalesSettingsDto>(key, { ...previous, exibirCanceladas })
            return { previous }
        },
        onError: (error, _value, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar a configuração."))
        },
        onSuccess: (settings) => {
            queryClient.setQueryData(key, settings)
            void queryClient.invalidateQueries({ queryKey: clientHistoryPreferenceKeys.all(slug) })
            toast.success(settings.exibirCanceladas ? "O histórico do cliente passa a exibir as canceladas." : "O histórico do cliente deixa de exibir as canceladas.")
        },
    })
}
