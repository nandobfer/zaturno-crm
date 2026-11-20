"use client"

import type { MyDayDto } from "../types"
import type { DashboardFilters } from "./useDashboardFilters"
import { useDashboardQuery } from "./useDashboardQuery"

/** Meu dia (FR-064): filas, próximas ações, leads quentes e recém-atribuídos. */
export function useMyDay(filters: DashboardFilters) {
    return useDashboardQuery<MyDayDto>("my-day", filters)
}
