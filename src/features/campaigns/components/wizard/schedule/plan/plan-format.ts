import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import type { PlanDay, PlanLimit } from "../../../../utils/schedule-plan"

export const LIMIT_LABEL: Record<PlanLimit, string> = { janela: "Limitado pela janela", limite_diario: "Limitado pelo canal" }

/** Dia da semana em 3 letras ("seg", "ter", "sáb"). */
export const weekdayShort = (date: Date) => format(date, "EEEE", { locale: ptBR }).slice(0, 3)

/** "seg, 06/10" (dia do plano em Brasília). */
export const dayLabel = (iso: string) => {
    const date = new Date(`${iso}T12:00:00`)
    return `${weekdayShort(date)}, ${format(date, "dd/MM")}`
}

export interface PlanDayRow extends PlanDay {
    acumulado: number
}

/** Dias com o acumulado de envios. */
export function withAccumulated(days: readonly PlanDay[]): PlanDayRow[] {
    let total = 0
    return days.map((day) => {
        total += day.envios
        return { ...day, acumulado: total }
    })
}

/** "qui, 09/10 às 11:20". */
export function finishLabel(iso: string): string {
    const date = new Date(iso)
    return `${weekdayShort(date)}, ${format(date, "dd/MM 'às' HH:mm")}`
}
