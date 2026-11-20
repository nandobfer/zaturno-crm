"use client"

import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import api from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { ClientCreditDto, ClientFleetDto, ClientPurchaseSummaryDto, ClientPurchasesDto } from "@/features/data-sources/panels/types"

/**
 * Painéis da fonte na ficha (ADR 0002), lidos na hora. As chaves ficam sob `["clients", slug]`: a sincronização
 * (`clients-synced`) também refaz estes cartões. Dado da fonte: 5 min de cache bastam.
 */
const key = (slug: string, clientId: string, part: string) => ["clients", slug, "paineis", clientId, part] as const
const STALE_MS = 5 * 60_000

async function get<T>(url: string, params?: Record<string, unknown>): Promise<T> {
    const { data } = await api.get<ApiResponse<T>>(url, { params })
    if (!data.success || data.data === undefined) throw new Error(data.error ?? "Resposta inválida")
    return data.data
}

export function useClientPurchases(clientId: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useInfiniteQuery({
        queryKey: key(slug, clientId, "compras"),
        initialPageParam: 0,
        queryFn: ({ pageParam }) => get<ClientPurchasesDto>(`/${slug}/clients/${clientId}/paineis/compras`, { offset: pageParam }),
        getNextPageParam: (last) => last.nextOffset ?? undefined,
        enabled: enabled && Boolean(slug),
        staleTime: STALE_MS,
        retry: false,
    })
}

export function useClientPurchaseSummary(clientId: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: key(slug, clientId, "resumo"),
        queryFn: () => get<ClientPurchaseSummaryDto>(`/${slug}/clients/${clientId}/paineis/resumo`),
        enabled: enabled && Boolean(slug),
        staleTime: STALE_MS,
        retry: false,
    })
}

export function useClientCredit(clientId: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: key(slug, clientId, "credito"),
        queryFn: () => get<ClientCreditDto>(`/${slug}/clients/${clientId}/paineis/credito`),
        enabled: enabled && Boolean(slug),
        staleTime: STALE_MS,
        retry: false,
    })
}

export function useClientFleet(clientId: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: key(slug, clientId, "frota"),
        queryFn: () => get<ClientFleetDto>(`/${slug}/clients/${clientId}/paineis/frota`),
        enabled: enabled && Boolean(slug),
        staleTime: STALE_MS,
        retry: false,
    })
}
