"use client"

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback } from "react"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { StockStatus } from "../constants"
import type { StockLookupDto, StockMatrixDto, StockSettingsDto } from "../types"

export interface StockFilters {
    busca: string
    filial: string[]
    categoria: string[]
    situacao: StockStatus[]
}

export const stockKeys = {
    all: (slug: string) => ["stock", slug] as const,
    settings: (slug: string) => ["stock", slug, "settings"] as const,
    matrix: (slug: string, filters: StockFilters) => ["stock", slug, "matrix", filters] as const,
    lookup: (slug: string, productIds: readonly string[], clienteId: string | null) => ["stock", slug, "lookup", [...productIds].sort(), clienteId] as const,
    search: (slug: string, busca: string, clienteId: string | null) => ["stock", slug, "search", busca, clienteId] as const,
    product: (slug: string, id: string) => ["stock", slug, "product", id] as const,
}

const list = (values: readonly string[]) => (values.length ? values.join(",") : undefined)

/**
 * A pessoa vê estoque? Permissão `stock.view` E a empresa com fonte de estoque (sem fonte, nada de
 * estoque aparece). Enquanto carrega, `enabled` é `false`: nada pisca.
 */
export function useStockAccess(): { enabled: boolean; isLoading: boolean; fonte: StockSettingsDto["fonte"] } {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const allowed = can("stock.view")
    const query = useQuery({
        queryKey: stockKeys.settings(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<StockSettingsDto>>(`/${slug}/stock/settings`)).data),
        enabled: Boolean(slug) && allowed,
        staleTime: 60_000,
    })
    return { enabled: allowed && Boolean(query.data?.ativo), isLoading: allowed && query.isLoading, fonte: allowed ? (query.data?.fonte ?? null) : null }
}

export function useStockMatrix(filters: StockFilters, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: stockKeys.matrix(slug, filters),
        queryFn: async () =>
            unwrapApi(
                (
                    await api.get<ApiResponse<StockMatrixDto>>(`/${slug}/stock`, {
                        params: { busca: filters.busca || undefined, filial: list(filters.filial), categoria: list(filters.categoria), situacao: list(filters.situacao) },
                    })
                ).data,
            ),
        enabled: Boolean(slug) && enabled,
        placeholderData: keepPreviousData,
    })
}

/** Estoque dos produtos (ids) em todas as filiais; com `clienteId`, a filial do cliente vem primeiro. */
export function useStockLookup(productIds: readonly string[], { clienteId = null, enabled = true }: { clienteId?: string | null; enabled?: boolean } = {}) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: stockKeys.lookup(slug, productIds, clienteId),
        queryFn: async () =>
            unwrapApi((await api.get<ApiResponse<StockLookupDto>>(`/${slug}/stock/lookup`, { params: { productIds: [...productIds].sort().join(","), clienteId: clienteId ?? undefined } })).data),
        enabled: Boolean(slug) && enabled && productIds.length > 0,
        placeholderData: keepPreviousData,
    })
}

/** Consultar estoque (Atendimento): busca por nome ou código. */
export function useStockSearch(busca: string, { clienteId = null, enabled = true }: { clienteId?: string | null; enabled?: boolean } = {}) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: stockKeys.search(slug, busca, clienteId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<StockLookupDto>>(`/${slug}/stock/lookup`, { params: { busca: busca || undefined, clienteId: clienteId ?? undefined } })).data),
        enabled: Boolean(slug) && enabled,
        placeholderData: keepPreviousData,
    })
}

export function useProductStock(productId: string, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: stockKeys.product(slug, productId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<StockLookupDto>>(`/${slug}/products/${productId}/stock`)).data),
        enabled: Boolean(slug) && enabled,
    })
}

export function useInvalidateStock() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useCallback(() => void queryClient.invalidateQueries({ queryKey: stockKeys.all(slug) }), [queryClient, slug])
}
