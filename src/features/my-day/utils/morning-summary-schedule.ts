import { minutesOf } from "@/features/agenda/utils/brasilia-time"
import { brasiliaDay } from "@/features/offers/constants"
import { SUMMARY_CATCH_UP_MINUTES, WEEKDAY_LONG } from "../constants"

/** Horário do resumo matinal (issue #90), puro: dia da semana e minutos no fuso de Brasília (UTC−3). */

const BRASILIA_OFFSET_MS = 3 * 3_600_000

/** Dia da semana (0 = domingo) e minutos desde 00:00 em Brasília. */
export function brasiliaClock(now: Date): { weekday: number; minutes: number; day: string } {
    const local = new Date(now.getTime() - BRASILIA_OFFSET_MS)
    return { weekday: local.getUTCDay(), minutes: local.getUTCHours() * 60 + local.getUTCMinutes(), day: brasiliaDay(now) }
}

/**
 * Está na hora de enviar? Hoje é um dos dias marcados e agora está entre o horário e o horário + a janela de
 * recuperação (o agendador pode ter ficado parado; depois disso, "bom dia" à tarde não é enviado).
 */
export function isSummaryDue(settings: { ativo: boolean; horario: string; dias: readonly number[] }, now: Date): boolean {
    if (!settings.ativo) return false
    const clock = brasiliaClock(now)
    if (!settings.dias.includes(clock.weekday)) return false
    const start = minutesOf(settings.horario)
    return clock.minutes >= start && clock.minutes < start + SUMMARY_CATCH_UP_MINUTES
}

/** "de segunda a sexta", "segunda, quarta e sexta", "todos os dias". */
export function weekdaysText(dias: readonly number[]): string {
    const sorted = [...new Set(dias)].sort((a, b) => a - b)
    if (sorted.length === 7) return "todos os dias"
    const consecutive = sorted.length >= 3 && sorted.every((day, index) => index === 0 || day === sorted[index - 1]! + 1)
    if (consecutive) return `de ${WEEKDAY_LONG[sorted[0]!]} a ${WEEKDAY_LONG[sorted[sorted.length - 1]!]}`
    const names = sorted.map((day) => WEEKDAY_LONG[day]!)
    return names.length <= 1 ? (names[0] ?? "nenhum dia") : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`
}
