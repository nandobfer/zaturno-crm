import { addDays, format, isWeekend, parseISO } from "date-fns"
import { shiftDay } from "@/features/agenda/utils/brasilia-time"
import type { VisitResult } from "../constants"

/**
 * Próximo passo sugerido depois do check-out (issue #51, puro). O vendedor confirma, ajusta ou descarta.
 * - Sem venda → nova visita dentro do ciclo do cliente;
 * - Proposta → tarefa de retorno no prazo da proposta (sem proposta ligada, em 7 dias);
 * - Cliente ausente → reagendar a visita (próximo dia útil).
 * Venda não sugere nada.
 */

export type NextStepSuggestion =
    | { tipo: "visita"; data: string; inicio: string; fim: string; motivo: string }
    | { tipo: "tarefa"; prazo: string; titulo: string; motivo: string }

export const PROPOSAL_FALLBACK_DAYS = 7
const DEFAULT_SLOT = { inicio: "09:00", fim: "10:00" } as const

/** Próximo dia útil (segunda a sexta) depois de `day`. */
export function nextBusinessDay(day: string): string {
    let next = addDays(parseISO(day), 1)
    while (isWeekend(next)) next = addDays(next, 1)
    return format(next, "yyyy-MM-dd")
}

export interface NextStepInput {
    resultado: VisitResult
    /** Dia de Brasília do check-out. */
    hoje: string
    /** Prazo do ciclo do cliente (dias). */
    prazoCicloDias: number
    /** Proposta ligada: número e o último dia da validade. */
    proposta?: { numero: string; validaAte: string } | null
}

export function suggestNextStep(input: NextStepInput): NextStepSuggestion | null {
    switch (input.resultado) {
        case "sem_venda":
            return { tipo: "visita", data: shiftDay(input.hoje, input.prazoCicloDias), ...DEFAULT_SLOT, motivo: "Nova visita dentro do ciclo do cliente" }
        case "ausente":
            return { tipo: "visita", data: nextBusinessDay(input.hoje), ...DEFAULT_SLOT, motivo: "Reagendar a visita" }
        case "proposta":
            return {
                tipo: "tarefa",
                prazo: input.proposta?.validaAte && input.proposta.validaAte >= input.hoje ? input.proposta.validaAte : shiftDay(input.hoje, PROPOSAL_FALLBACK_DAYS),
                titulo: input.proposta ? `Retorno da proposta ${input.proposta.numero}` : "Retorno da proposta",
                motivo: "Retorno no prazo da proposta",
            }
        case "venda":
            return null
    }
}
