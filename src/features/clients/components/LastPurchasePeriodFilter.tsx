"use client"

import { format, subMonths } from "date-fns"
import { CalendarClock, CalendarRange, CalendarX } from "lucide-react"
import { PresetDateRangeFilter, type DatePreset } from "@/components/crm/preset-date-range-filter"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"

const iso = (date: Date) => format(date, "yyyy-MM-dd")
const monthsAgo = (months: number) => iso(subMonths(new Date(), months))

/** Atalhos de inatividade: última compra antes de N meses atrás, ou entre 12 e 24 meses atrás. */
export const LAST_PURCHASE_PRESETS: readonly DatePreset[] = [
    { key: "mais-6m", label: "Há mais de 6 meses", icon: CalendarClock, getRange: () => ({ startDate: "", endDate: monthsAgo(6) }) },
    { key: "mais-12m", label: "Há mais de 12 meses", icon: CalendarX, getRange: () => ({ startDate: "", endDate: monthsAgo(12) }) },
    { key: "12-24m", label: "Entre 12 e 24 meses", icon: CalendarRange, getRange: () => ({ startDate: monthsAgo(24), endDate: monthsAgo(12) }) },
]

interface LastPurchasePeriodFilterProps {
    startDate: string
    endDate: string
    onChange: (range: { compraDe: string; compraAte: string }) => void
}

/**
 * Filtro "Período da última compra" (GO-DEV-873): datas de/até da última compra, inclusive, ao lado do
 * filtro de situação. Quem não tem compra registrada fica de fora com o período ativo.
 */
export function LastPurchasePeriodFilter({ startDate, endDate, onChange }: LastPurchasePeriodFilterProps) {
    return (
        <FilterGroup label="Período da última compra" className="min-w-[220px] flex-1">
            <PresetDateRangeFilter
                startDate={startDate}
                endDate={endDate}
                onChange={(range) => onChange({ compraDe: range.startDate, compraAte: range.endDate })}
                emptyLabel="Qualquer data"
                presets={LAST_PURCHASE_PRESETS}
            />
        </FilterGroup>
    )
}
