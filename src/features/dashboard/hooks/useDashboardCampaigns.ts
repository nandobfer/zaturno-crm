"use client"

import type { CampaignsDashboardDto } from "../types"
import type { DashboardFilters } from "./useDashboardFilters"
import { useDashboardQuery } from "./useDashboardQuery"

/** Campanhas (FR-069); métricas de disparo chegam como dependência. */
export function useDashboardCampaigns(filters: DashboardFilters) {
    return useDashboardQuery<CampaignsDashboardDto>("campaigns", filters)
}
