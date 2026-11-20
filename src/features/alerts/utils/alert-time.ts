import { addBusinessDays, format, parseISO } from "date-fns"
import { brasiliaDay, brasiliaDayStart } from "@/features/offers/constants"

/** Datas no horário de Brasília para os textos dos alertas. */
const TZ = "America/Sao_Paulo"
const dayMonth = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" })
const hourMinute = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false })

/** "21/10" */
export const brDayMonth = (value: Date | string): string => dayMonth.format(new Date(value))
/** "16:12" */
export const brTime = (value: Date | string): string => hourMinute.format(new Date(value))
/** "21/10 às 16:12" */
export const brDateTime = (value: Date | string): string => `${brDayMonth(value)} às ${brTime(value)}`

/** "1 dia" / "3 dias" (unidade no plural quando ≠ 1). */
export const plural = (count: number, singular: string, pluralForm: string): string => `${count} ${count === 1 ? singular : pluralForm}`

/** Dia (`yyyy-MM-dd`) somado de `days` dias úteis (segunda a sexta, sem feriados). */
export function addBusinessDaysToDay(day: string, days: number): string {
    return format(addBusinessDays(parseISO(day), days), "yyyy-MM-dd")
}

/**
 * Prazo em dias úteis a partir de um instante, no horário de Brasília: o mesmo horário, `days` dias
 * úteis depois. Ex.: sexta 16:12 + 2 dias úteis = terça 16:12.
 */
export function businessDeadline(from: Date, days: number): Date {
    const day = brasiliaDay(from)
    const offset = from.getTime() - brasiliaDayStart(day).getTime()
    return new Date(brasiliaDayStart(addBusinessDaysToDay(day, days)).getTime() + offset)
}
