"use client"

import type { MyResultsDto } from "../types"
import type { DashboardFilters } from "./useDashboardFilters"
import { useDashboardQuery } from "./useDashboardQuery"

/** Meus resultados (FR-065), sem comparação com outros vendedores. */
export function useMyResults(filters: DashboardFilters) {
    return useDashboardQuery<MyResultsDto>("my-results", filters)
}
