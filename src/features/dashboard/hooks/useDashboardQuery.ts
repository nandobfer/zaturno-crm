"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { dashboardParams, type DashboardFilters } from "./useDashboardFilters"

export type DashboardEndpoint = "my-day" | "my-results" | "team" | "results" | "base" | "campaigns" | "campaign-report" | "my-campaign-goals"

export const dashboardKeys = {
    all: (slug: string) => ["dashboard", slug] as const,
    endpoint: (slug: string, endpoint: DashboardEndpoint) => ["dashboard", slug, endpoint] as const,
    data: (slug: string, endpoint: DashboardEndpoint, filters: DashboardFilters) => ["dashboard", slug, endpoint, filters] as const,
}

/** Consulta de uma aba: cada aba tem o seu estado de carregamento/erro independente (FR-071). */
export function useDashboardQuery<T>(endpoint: DashboardEndpoint, filters: DashboardFilters) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: dashboardKeys.data(slug, endpoint, filters),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<T>>(`/${slug}/dashboard/${endpoint}`, { params: dashboardParams(filters) })).data),
        placeholderData: keepPreviousData,
        enabled: Boolean(slug),
    })
}
