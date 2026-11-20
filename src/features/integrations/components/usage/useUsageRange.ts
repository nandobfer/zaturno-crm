"use client"

import { useMemo } from "react"
import { DATE_PRESET } from "@/components/crm/preset-date-range-filter"
import { urlFilterCodecs, useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { usageRangeQuery, type UsageRangeQuery } from "../../usage-range"

const RANGE_SCHEMA = { usageFrom: urlFilterCodecs.string(), usageTo: urlFilterCodecs.string() }

export type UsageView = "invalid" | "loading" | "error" | "empty" | "data"

/** Período das abas Consumo na URL (`usageFrom`/`usageTo`, padrão "Último mês", omitido). */
export function useUsageRange() {
    const defaults = useMemo(() => {
        const range = DATE_PRESET.month.getRange()
        return { usageFrom: range.startDate, usageTo: range.endDate }
    }, [])
    const [range, setRange] = useUrlFilters(defaults, RANGE_SCHEMA)
    const query: UsageRangeQuery | null = useMemo(() => usageRangeQuery(range.usageFrom, range.usageTo), [range.usageFrom, range.usageTo])
    return { range, setRange, defaults, query, reset: () => setRange(defaults) }
}

/** Estado exibido pela aba Consumo. */
export function usageView(query: UsageRangeQuery | null, result: { isLoading: boolean; isError: boolean }, empty: boolean): UsageView {
    if (query === null) return "invalid"
    if (result.isLoading) return "loading"
    if (result.isError) return "error"
    return empty ? "empty" : "data"
}
