"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { MyCampaignGoalsDto } from "../types"
import { dashboardKeys } from "./useDashboardQuery"

/** Metas das campanhas em andamento com clientes da minha carteira (independe dos filtros de período). */
export function useMyCampaignGoals() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: dashboardKeys.endpoint(slug, "my-campaign-goals"),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MyCampaignGoalsDto>>(`/${slug}/dashboard/my-campaign-goals`)).data),
        enabled: Boolean(slug),
    })
}
