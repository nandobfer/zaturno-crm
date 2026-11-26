"use client"

import { keepPreviousData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { PortfolioResponse } from "@/features/clients/types"
import { LEADS_BULK_EVENT } from "@/features/funnel/constants"
import { PORTFOLIO_PAGE_SIZE, type PortfolioOrder, type PortfolioView } from "../constants"
import { TASKS_EVENT } from "@/features/tasks/constants"
import { APPOINTMENTS_EVENT } from "@/features/agenda/constants"

/**
 * Minha carteira (issue #49). A consulta fica sob `["clients", slug]`: os eventos de clientes
 * (`useClientsRealtime`, montado na área da empresa) já a refazem; os de lead (criado, movido,
 * atribuído) a refazem por `usePortfolioRealtime`, para "Criar lead" virar "Abrir lead" para todos.
 */

export interface PortfolioFilters {
    visao: PortfolioView
    busca: string
    compras: string[]
    vendedor: string[]
    ordem: PortfolioOrder
    /** Agente Classificador (só com ele ligado). */
    classe: string[]
    recompra: string[]
    /** Alertas (issue #89): "Com tarefa atrasada". */
    alerta: string[]
    /** Importância do cliente (issue #87). */
    importancia: string[]
}

export const portfolioKeys = {
    all: (slug: string) => ["clients", slug, "portfolio"] as const,
    list: (slug: string, filters: PortfolioFilters) => ["clients", slug, "portfolio", filters] as const,
}

export function usePortfolio(filters: PortfolioFilters, enabled = true) {
    const slug = useCompanySlug()
    return useInfiniteQuery({
        queryKey: portfolioKeys.list(slug, filters),
        initialPageParam: 0,
        queryFn: async ({ pageParam }) =>
            unwrapApi(
                (
                    await api.get<ApiResponse<PortfolioResponse>>(`/${slug}/clients/portfolio`, {
                        params: {
                            visao: filters.visao,
                            busca: filters.busca || undefined,
                            compras: filters.compras.length ? filters.compras.join(",") : undefined,
                            vendedor: filters.visao === "equipe" && filters.vendedor.length ? filters.vendedor.join(",") : undefined,
                            classe: filters.classe.length ? filters.classe.join(",") : undefined,
                            recompra: filters.recompra.length ? filters.recompra.join(",") : undefined,
                            ordem: filters.ordem,
                            alerta: filters.alerta.length ? filters.alerta.join(",") : undefined,
                            importancia: filters.importancia.length ? filters.importancia.join(",") : undefined,
                            offset: pageParam,
                            limit: PORTFOLIO_PAGE_SIZE,
                        },
                    })
                ).data,
            ),
        getNextPageParam: (last) => last.nextOffset ?? undefined,
        placeholderData: keepPreviousData,
        enabled: enabled && Boolean(slug),
    })
}

export function usePortfolioRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: portfolioKeys.all(slug) })
    useCompanyRealtime({ "lead-created": refresh, "lead-moved": refresh, "lead-assigned": refresh, "lead-updated": refresh, [LEADS_BULK_EVENT]: refresh, [TASKS_EVENT]: refresh, [APPOINTMENTS_EVENT]: refresh })
}
