"use client"

import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { CLIENT_BOLSAO_EVENT } from "@/features/clients/utils/client-bolsao"
import { PORTFOLIO_PAGE_SIZE } from "@/features/portfolio/constants"
import { PORTFOLIOS_EVENT } from "../constants"
import type { CoverageDto, PendingDto, PortfolioSellerDto, PortfoliosClientsResponse } from "../types"

/**
 * Consultas da tela Carteiras (issue #88). A lista de clientes fica sob `["clients", slug]` (os eventos
 * de clientes a refazem); coberturas, pendências e vendedores sob `["portfolios", slug]`.
 */

export interface PortfoliosClientsFilters {
    busca: string
    vendedor: string[]
    filial: string[]
    cidade: string[]
    compras: string[]
    alerta: string[]
    /** "Comprou o produto": os produtos e o período em meses ("3", "6", "12" ou "24"). */
    produtos: string[]
    meses: string
}

export const portfoliosKeys = {
    all: (slug: string) => ["portfolios", slug] as const,
    clientsAll: (slug: string) => ["clients", slug, "portfolios"] as const,
    clients: (slug: string, filters: PortfoliosClientsFilters) => ["clients", slug, "portfolios", filters] as const,
    sellers: (slug: string) => ["portfolios", slug, "sellers"] as const,
    coverages: (slug: string) => ["portfolios", slug, "coverages"] as const,
    pending: (slug: string) => ["portfolios", slug, "pending"] as const,
    requests: (slug: string) => ["portfolios", slug, "my-requests"] as const,
    cities: (slug: string) => ["portfolios", slug, "request-cities"] as const,
    returnSettings: (slug: string) => ["portfolios", slug, "return-settings"] as const,
    saleTrialSettings: (slug: string) => ["portfolios", slug, "sale-trial-settings"] as const,
}

export const csv = (values: readonly string[]) => (values.length ? values.join(",") : undefined)

export function portfoliosClientsParams(filters: PortfoliosClientsFilters) {
    return {
        busca: filters.busca || undefined,
        vendedor: csv(filters.vendedor),
        filial: csv(filters.filial),
        cidade: csv(filters.cidade),
        compras: csv(filters.compras),
        alerta: csv(filters.alerta),
        produtos: csv(filters.produtos),
        // O período só vale com produto escolhido.
        meses: filters.produtos.length ? filters.meses : undefined,
    }
}

export function usePortfoliosClients(filters: PortfoliosClientsFilters, enabled = true) {
    const slug = useCompanySlug()
    return useInfiniteQuery({
        queryKey: portfoliosKeys.clients(slug, filters),
        initialPageParam: 0,
        queryFn: async ({ pageParam }) =>
            unwrapApi((await api.get<ApiResponse<PortfoliosClientsResponse>>(`/${slug}/portfolios/clients`, { params: { ...portfoliosClientsParams(filters), offset: pageParam, limit: PORTFOLIO_PAGE_SIZE } })).data),
        getNextPageParam: (last) => last.nextOffset ?? undefined,
        placeholderData: keepPreviousData,
        enabled: enabled && Boolean(slug),
    })
}

export function usePortfolioSellers(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: portfoliosKeys.sellers(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PortfolioSellerDto[]>>(`/${slug}/portfolios/sellers`)).data),
        enabled: enabled && Boolean(slug),
        staleTime: 30_000,
    })
}

export function useCoverages(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: portfoliosKeys.coverages(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CoverageDto[]>>(`/${slug}/portfolios/coverages`)).data),
        enabled: enabled && Boolean(slug),
    })
}

export function usePending(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: portfoliosKeys.pending(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PendingDto>>(`/${slug}/portfolios/pending`)).data),
        enabled: enabled && Boolean(slug),
    })
}

/** Tempo real: a carteira mudou (transferência, cobertura, pedido, devolução) ou um cliente entrou/saiu do Bolsão. */
export function usePortfoliosRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = () => {
        void queryClient.invalidateQueries({ queryKey: portfoliosKeys.all(slug) })
        void queryClient.invalidateQueries({ queryKey: ["clients", slug] })
    }
    useCompanyRealtime({ [PORTFOLIOS_EVENT]: refresh, [CLIENT_BOLSAO_EVENT]: refresh })
}
