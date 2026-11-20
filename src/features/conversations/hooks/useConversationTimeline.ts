"use client"

import { useMemo } from "react"
import { useInfiniteQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { TimelineResponse } from "../types"
import { flattenTimeline } from "../utils/timeline"
import { conversationKeys, pollInterval } from "./useConversations"

/**
 * Linha do tempo (mensagens + eventos) com paginação PARA TRÁS: a primeira página é a mais
 * recente; "carregar anteriores" pede `antes` = data do item mais antigo já carregado.
 * `items` sai em ordem crescente, sem duplicatas.
 */
export function useConversationTimeline(conversationId: string | null) {
    const slug = useCompanySlug()
    const query = useInfiniteQuery({
        queryKey: conversationKeys.timeline(slug, conversationId ?? ""),
        initialPageParam: undefined as string | undefined,
        queryFn: async ({ pageParam }) =>
            unwrapApi(
                (await api.get<ApiResponse<TimelineResponse>>(`/${slug}/conversations/${conversationId}/timeline`, { params: { antes: pageParam, limit: 50 } })).data,
            ),
        getNextPageParam: (last) => (last.hasMore ? last.items.find((item) => item.kind === "message")?.em : undefined),
        enabled: Boolean(slug && conversationId),
        refetchInterval: pollInterval,
    })
    const items = useMemo(() => flattenTimeline(query.data?.pages), [query.data])
    return { ...query, items }
}
