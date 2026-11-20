import { differenceInCalendarDays, format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import type { ClientNextStepDto } from "../types"

/** "23/10". */
export const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`

/** "23/10/2026". */
export const fullDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`

/** "14h" ou "14h30". */
export function hourLabel(time: string): string {
    const [hours, minutes] = time.split(":")
    return minutes === "00" ? `${Number(hours)}h` : `${Number(hours)}h${minutes}`
}

/** "qui., 23 de out." (cabeçalho da Agenda). */
export const weekdayLabel = (day: string) => format(parseISO(day), "EEE, d 'de' MMM", { locale: ptBR })

/** "quinta-feira, 23 de outubro de 2026". */
export const longDayLabel = (day: string) => format(parseISO(day), "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR })

/** Prazo da tarefa: "Hoje", "Amanhã", "Venceu ontem", "Venceu há 3 dias" ou a data. */
export function dueLabel(prazo: string, today: string): string {
    const days = differenceInCalendarDays(parseISO(prazo), parseISO(today))
    if (days === 0) return "Hoje"
    if (days === 1) return "Amanhã"
    if (days === -1) return "Venceu ontem"
    if (days < -1) return `Venceu há ${-days} dias`
    return fullDay(prazo)
}

/** Partes do "Próximo passo" da Minha carteira. */
export function nextStepParts(step: ClientNextStepDto | null): { compromisso: string | null; tarefas: string | null; atrasada: boolean; vazio: boolean } {
    if (!step) return { compromisso: null, tarefas: null, atrasada: false, vazio: true }
    const compromisso = step.compromisso ? `${step.compromisso.tipoNome} · ${shortDay(step.compromisso.data)}, ${hourLabel(step.compromisso.inicio)}` : null
    const tarefas = step.tarefaAtrasada ? "Tarefa atrasada" : step.tarefasAbertas > 0 ? (step.tarefasAbertas === 1 ? "1 tarefa aberta" : `${step.tarefasAbertas} tarefas abertas`) : null
    return { compromisso, tarefas, atrasada: step.tarefaAtrasada, vazio: !compromisso && !tarefas }
}
