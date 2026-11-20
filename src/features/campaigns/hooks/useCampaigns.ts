"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { CampaignStatusFilter } from "../constants"
import type { CampaignListItemDto } from "../types"

/** Filtros da lista de campanhas (na URL): busca, status e período de criação. */
export interface CampaignListFilters {
    busca: string
    /** Situações e `alteracao_pendente` (alteração aguardando aprovação, #293). */
    status: CampaignStatusFilter[]
    de: string
    ate: string
}

export const DEFAULT_CAMPAIGN_FILTERS: CampaignListFilters = { busca: "", status: [], de: "", ate: "" }

export const campaignKeys = {
    all: (slug: string) => ["campaigns", slug] as const,
    list: (slug: string, filters: CampaignListFilters) => ["campaigns", slug, "list", filters] as const,
    detail: (slug: string, id: string) => ["campaigns", slug, "detail", id] as const,
    audience: (slug: string, segment: string) => ["campaigns", slug, "audience", segment] as const,
    stockDemand: (slug: string, input: string) => ["campaigns", slug, "stock-demand", input] as const,
    readyAudiences: (slug: string, input: string) => ["campaigns", slug, "ready-audiences", input] as const,
    audienceClients: (slug: string, input: string) => ["campaigns", slug, "audience-clients", input] as const,
    productCategories: (slug: string) => ["campaigns", slug, "product-categories"] as const,
    templates: (slug: string) => ["campaigns", slug, "templates"] as const,
}

/** `yyyy-MM-dd` → fim do dia em Brasília (o período inclui o dia final inteiro). */
export function endOfDayParam(date: string): string | undefined {
    return date ? `${date}T23:59:59.999-03:00` : undefined
}

export function useCampaigns(filters: CampaignListFilters, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: campaignKeys.list(slug, filters),
        queryFn: async () =>
            unwrapApi(
                (
                    await api.get<ApiResponse<CampaignListItemDto[]>>(`/${slug}/campaigns`, {
                        params: {
                            busca: filters.busca.trim() || undefined,
                            status: filters.status.length ? filters.status.join(",") : undefined,
                            de: filters.de ? `${filters.de}T00:00:00.000-03:00` : undefined,
                            ate: endOfDayParam(filters.ate),
                        },
                    })
                ).data,
            ),
        placeholderData: keepPreviousData,
        enabled: Boolean(slug) && enabled,
    })
}
