"use client"

import type { BaseDto } from "../types"
import type { DashboardFilters } from "./useDashboardFilters"
import { useDashboardQuery } from "./useDashboardQuery"

/** Base (FR-068): só agregados, nunca nome ou documento de cliente. */
export function useBase(filters: DashboardFilters) {
    return useDashboardQuery<BaseDto>("base", filters)
}
