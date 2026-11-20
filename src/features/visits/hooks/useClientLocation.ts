"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { portfolioKeys } from "@/features/portfolio/hooks/usePortfolio"
import type { ClientLocationData } from "../schemas"
import type { ClientLocationDto, ClientVisitSummaryDto } from "../types"
import { visitKeys } from "./useVisits"

/** Correção da localização do cliente na ficha (`clients.edit`, auditada; issue #51), com resposta otimista. */
export function useCorrectClientLocation(clientId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = visitKeys.client(slug, clientId)
    return useMutation({
        mutationFn: async (input: ClientLocationData) => unwrapApi((await api.put<ApiResponse<ClientLocationDto>>(`/${slug}/clients/${clientId}/location`, input)).data),
        onMutate: async (input) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<ClientVisitSummaryDto>(key)
            if (previous) queryClient.setQueryData<ClientVisitSummaryDto>(key, { ...previous, localizacao: { ...input, origem: "manual", atualizadoEm: new Date().toISOString() } })
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível corrigir a localização"))
        },
        onSuccess: () => {
            toast.success("Localização do cliente corrigida.")
            void queryClient.invalidateQueries({ queryKey: portfolioKeys.all(slug) })
        },
    })
}
