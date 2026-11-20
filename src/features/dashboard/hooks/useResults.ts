"use client"

import type { ResultsDto } from "../types"
import type { DashboardFilters } from "./useDashboardFilters"
import { useDashboardQuery } from "./useDashboardQuery"

/** Resultados (FR-067); comparativos da Diretoria vêm só para quem tem a aba Base. */
export function useResults(filters: DashboardFilters) {
    return useDashboardQuery<ResultsDto>("results", filters)
}
