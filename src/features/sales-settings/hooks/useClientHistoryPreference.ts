"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { DEFAULT_SHOW_CANCELLED } from "../schemas"
import type { ClientHistoryPreferenceDto } from "../types"

export const clientHistoryPreferenceKeys = { all: (slug: string) => ["me", slug, "preferences", "client-history"] as const }

const endpoint = (slug: string) => `/${slug}/me/preferences/client-history`

/** Configuração efetiva do histórico do cliente: preferência própria ?? padrão da empresa. */
export function useClientHistoryPreference(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: clientHistoryPreferenceKeys.all(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ClientHistoryPreferenceDto>>(endpoint(slug))).data),
        enabled: Boolean(slug) && enabled,
        retry: false,
    })
}

/** Enquanto carrega (ou se falhar), vale o padrão do produto. */
export const effectiveShowCancelled = (preference: ClientHistoryPreferenceDto | undefined) => preference?.efetiva ?? DEFAULT_SHOW_CANCELLED

/**
 * "Mostrar canceladas": resposta otimista e, se a gravação falhar, o switch volta e aparece o
 * aviso. Escolher o mesmo valor do padrão da empresa apaga a preferência própria (`DELETE`): a
 * pessoa volta a seguir a empresa, inclusive nas mudanças futuras; outro valor grava (`PUT`).
 */
export function useSaveClientHistoryPreference() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = clientHistoryPreferenceKeys.all(slug)
    const followsCompany = (value: boolean) => queryClient.getQueryData<ClientHistoryPreferenceDto>(key)?.empresa === value
    const mutation = useMutation({
        mutationFn: async ({ value, reset }: { value: boolean; reset: boolean }) =>
            unwrapApi((reset ? await api.delete<ApiResponse<ClientHistoryPreferenceDto>>(endpoint(slug)) : await api.put<ApiResponse<ClientHistoryPreferenceDto>>(endpoint(slug), { exibirCanceladas: value })).data),
        onMutate: async ({ value, reset }) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<ClientHistoryPreferenceDto>(key)
            if (previous) queryClient.setQueryData<ClientHistoryPreferenceDto>(key, { ...previous, usuario: reset ? null : value, efetiva: value })
            return { previous }
        },
        onError: (error, _value, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar a sua preferência."))
        },
        onSuccess: (preference, { value }) => {
            queryClient.setQueryData(key, preference)
            toast.success(value ? "As canceladas aparecem no histórico." : "As canceladas não aparecem mais no histórico.")
        },
    })
    return { ...mutation, save: (value: boolean) => mutation.mutate({ value, reset: followsCompany(value) }) }
}
