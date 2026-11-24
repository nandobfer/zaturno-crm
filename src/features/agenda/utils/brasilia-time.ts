import { addDays, format, parseISO, startOfWeek } from "date-fns"

/**
 * Horário de Brasília (sem horário de verão desde 2019: UTC-3 fixo). Datas trafegam como
 * `YYYY-MM-DD` e horas como `HH:mm`; o instante gravado é o UTC equivalente.
 */

export const HOUR_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
export const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** Instante (UTC) de um dia + hora de Brasília. */
export function brasiliaInstant(day: string, time: string): Date {
    return new Date(`${day}T${time}:00.000-03:00`)
}

/** Minutos desde a meia-noite de `HH:mm`. */
export function minutesOf(time: string): number {
    const [hours, minutes] = time.split(":").map(Number)
    return (hours ?? 0) * 60 + (minutes ?? 0)
}

/** `HH:mm` a partir de minutos desde a meia-noite (limitado ao dia). */
export function timeOf(totalMinutes: number): string {
    const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)))
    return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`
}

/** Minutos desde a meia-noite de Brasília (UTC-3 fixo) no instante `now`. */
export function brasiliaMinutes(now: Date): number {
    return (now.getUTCHours() * 60 + now.getUTCMinutes() - 3 * 60 + 24 * 60) % (24 * 60)
}

/** Dia (`YYYY-MM-DD`) somado de `days` dias. */
export function shiftDay(day: string, days: number): string {
    return format(addDays(parseISO(day), days), "yyyy-MM-dd")
}

/** Os 7 dias (segunda a domingo) da semana do dia informado. */
export function weekDays(day: string): string[] {
    const monday = startOfWeek(parseISO(day), { weekStartsOn: 1 })
    return Array.from({ length: 7 }, (_, index) => format(addDays(monday, index), "yyyy-MM-dd"))
}
