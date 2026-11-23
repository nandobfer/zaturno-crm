"use client"

import { useContext, useMemo } from "react"
import { QueryClient, QueryClientContext, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { colorOf, labelOf, type FunnelBoardDto } from "../board"
import { FUNNEL_COLUMNS_EVENT } from "../constants"

export const funnelBoardKeys = { all: (slug: string) => ["funnel-board", slug] as const }

export const funnelBoardPath = (slug: string) => `/${slug}/funnel`

/** Sem `QueryClientProvider` (telas isoladas em teste): a consulta fica parada e os rótulos caem no padrão de fábrica. */
const IDLE_CLIENT = new QueryClient()

/**
 * Quadro do funil da empresa da rota (ZC-29): colunas, ordem do kanban e automações. Fonte única dos
 * rótulos e cores das etapas nas telas (`labelOf`/`colorOf`); sem quadro carregado, os de fábrica.
 */
export function useFunnelBoard() {
    const slug = useCompanySlug()
    const provided = useContext(QueryClientContext)
    const query = useQuery(
        {
            queryKey: funnelBoardKeys.all(slug),
            queryFn: async () => unwrapApi((await api.get<ApiResponse<FunnelBoardDto>>(`${funnelBoardPath(slug)}/board`)).data),
            enabled: Boolean(slug) && Boolean(provided),
            staleTime: 60_000,
        },
        provided ?? IDLE_CLIENT,
    )
    // Formato inesperado (rota antiga, payload de outra tela no mock): vale o quadro de fábrica.
    const board = query.data && Array.isArray(query.data.colunas) ? query.data : undefined
    const labels = useMemo(() => ({ labelOf: (key: string) => labelOf(board, key), colorOf: (key: string) => colorOf(board, key) }), [board])
    return { ...query, board, ...labels }
}

/** Tempo real: a configuração do quadro mudou (outra pessoa ou o assistente) → quadro e leads refazem. */
export function useFunnelBoardRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        [FUNNEL_COLUMNS_EVENT]: () => {
            void queryClient.invalidateQueries({ queryKey: funnelBoardKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: ["funnel", slug] })
        },
    })
}
