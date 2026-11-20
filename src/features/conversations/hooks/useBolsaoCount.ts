"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { BolsaoCountDto } from "../types"
import { conversationKeys, pollInterval } from "./useConversations"

/**
 * Contador do chip "Bolsão" (GO-DEV-708): escopo do usuário + filiais e cidades selecionadas (issue #245),
 * sem depender da busca. Traz também as cidades do Bolsão (opções do filtro). Atualizado pelo tempo real
 * da lista (ou por consulta periódica sem Pusher).
 */
export function useBolsaoCount(filial: string[], cidade: string[], enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: conversationKeys.bolsaoCount(slug, filial, cidade),
        queryFn: async () =>
            unwrapApi(
                (
                    await api.get<ApiResponse<BolsaoCountDto>>(`/${slug}/conversations/bolsao`, {
                        params: { filial: filial.length ? filial.join(",") : undefined, cidade: cidade.length ? cidade.join(",") : undefined },
                    })
                ).data,
            ),
        placeholderData: keepPreviousData,
        refetchInterval: pollInterval,
        enabled: Boolean(slug) && enabled,
    })
}
