"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { clientKeys, unwrapApi } from "@/features/clients/hooks/useClients"
import { SALES_SETTINGS_EVENT } from "@/features/sales-settings/schemas"
import { clientHistoryPreferenceKeys } from "@/features/sales-settings/hooks/useClientHistoryPreference"
import type { ClientDocumentDto } from "../types"

/** Histórico de cotações e propostas do cliente (todos os leads no escopo de quem vê). */
export function useClientProposals(clientId: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: clientKeys.proposals(slug, clientId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ClientDocumentDto[]>>(`/${slug}/clients/${clientId}/documents`)).data),
        enabled: Boolean(slug && clientId) && enabled,
    })
}

/**
 * Tempo real: `lead-updated` e `lead-moved` (cotação criada, enviada, aceita ou cancelada; proposta
 * gerada, enviada, lida ou com resultado, em outra tela ou por outra pessoa) refazem o histórico; o
 * payload só traz o lead, e a nova consulta respeita o escopo. O padrão da empresa para as
 * canceladas refaz a configuração efetiva.
 */
export function useClientProposalsRealtime(clientId: string, enabled: boolean) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = () => {
        if (enabled) void queryClient.invalidateQueries({ queryKey: clientKeys.proposals(slug, clientId) })
    }
    useCompanyRealtime({
        "lead-updated": refresh,
        // `lead-moved`: conversão e perda pelo funil também registram o resultado ("pelo funil").
        "lead-moved": refresh,
        [SALES_SETTINGS_EVENT]: () => {
            if (enabled) void queryClient.invalidateQueries({ queryKey: clientHistoryPreferenceKeys.all(slug) })
        },
    })
}
