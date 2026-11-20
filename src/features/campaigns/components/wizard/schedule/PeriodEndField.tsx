"use client"

import { useId } from "react"
import { Lock } from "lucide-react"
import { DatePicker } from "@/components/crm/date-picker"
import { FORM_GRID } from "@/components/crm/form-grid"
import { brasiliaDay } from "@/features/offers/constants"
import { formatDay } from "../../../utils/period-format"

interface PeriodEndFieldProps {
    inicio: string | null
    fim: string | null
    invalid?: boolean
    onChange: (fim: string | null) => void
}

const atNoon = (day: string) => new Date(`${day}T12:00:00`)

/**
 * Período de uma campanha em andamento (#293): a data início fica travada e só a data fim muda, a partir de
 * hoje (Brasília) e não antes do início.
 */
export function PeriodEndField({ inicio, fim, invalid, onChange }: PeriodEndFieldProps) {
    const endId = useId()
    const today = brasiliaDay(new Date())
    const first = inicio && inicio > today ? inicio : today
    return (
        <div className={FORM_GRID}>
            <div className="space-y-1.5">
                <span className="text-sm font-medium leading-none">Data início</span>
                <p className="flex h-10 items-center gap-2 rounded-md border bg-muted/40 px-3 text-sm tabular-nums text-muted-foreground">
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    {inicio ? formatDay(inicio) : "—"}
                </p>
            </div>
            <div className="space-y-1.5">
                <label htmlFor={endId} className="text-sm font-medium leading-none">
                    Data fim
                </label>
                <DatePicker id={endId} value={fim ?? ""} onChange={(value) => onChange(value || null)} disabled={{ before: atNoon(first) }} fromDate={atNoon(first)} placeholder="Escolha a data fim" aria-invalid={invalid} />
            </div>
        </div>
    )
}
