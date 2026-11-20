import { differenceInCalendarDays, parseISO } from "date-fns"
import { IMPORTANCE_LEVELS, type ImportanceLevel } from "@/features/client-importance/constants"
import { shiftDay } from "@/features/agenda/utils/brasilia-time"
import { brasiliaDay, brasiliaDayStart } from "@/features/offers/constants"
import type { VisitCycle } from "../constants"

/**
 * Ciclo de visita (issue #51, puro): prazo máximo entre duas visitas pela Importância do cliente. Passou do
 * prazo → "Visita vencida há {n} dias"; nunca visitado → "Nunca visitado" (também vencido). Cliente ainda
 * sem cálculo de importância usa o prazo de "Sem compra".
 */

export interface VisitCycleState {
    vencida: boolean
    nunca: boolean
    /** Dias além do prazo (só vencida com visita anterior). */
    vencidaHaDias: number | null
    /** Prazo do nível do cliente, em dias. */
    prazoDias: number
}

export const cycleLevel = (nivel: string | null | undefined): ImportanceLevel => ((IMPORTANCE_LEVELS as readonly string[]).includes(nivel ?? "") ? (nivel as ImportanceLevel) : "sem_compra")

export function visitCycleState(ultimaVisitaEm: Date | string | null | undefined, nivel: string | null | undefined, ciclo: VisitCycle, now: Date = new Date()): VisitCycleState {
    const prazoDias = ciclo[cycleLevel(nivel)]
    if (!ultimaVisitaEm) return { vencida: true, nunca: true, vencidaHaDias: null, prazoDias }
    const dias = differenceInCalendarDays(parseISO(brasiliaDay(now)), parseISO(brasiliaDay(ultimaVisitaEm)))
    const alem = dias - prazoDias
    return alem > 0 ? { vencida: true, nunca: false, vencidaHaDias: alem, prazoDias } : { vencida: false, nunca: false, vencidaHaDias: null, prazoDias }
}

/** Texto do selo: "Visita vencida há 3 dias", "Visita vencida há 1 dia" ou "Nunca visitado"; `null` em dia. */
export function visitCycleLabel(state: Pick<VisitCycleState, "vencida" | "nunca" | "vencidaHaDias"> | null | undefined): string | null {
    if (!state?.vencida) return null
    if (state.nunca || state.vencidaHaDias === null) return "Nunca visitado"
    return `Visita vencida há ${state.vencidaHaDias} ${state.vencidaHaDias === 1 ? "dia" : "dias"}`
}

/**
 * Filtro Mongo dos clientes com a visita vencida (ou nunca visitados) hoje: um trecho por nível de
 * importância (o sem cálculo vai com "Sem compra"). Vencida = última visita antes do início do dia
 * (hoje − prazo), em Brasília.
 */
export function overdueVisitFilter(ciclo: VisitCycle, now: Date = new Date()): Record<string, unknown> {
    const today = brasiliaDay(now)
    const late = (level: ImportanceLevel) => ({ $or: [{ ultimaVisitaEm: null }, { ultimaVisitaEm: { $lt: brasiliaDayStart(shiftDay(today, -ciclo[level])) } }] })
    return {
        $or: IMPORTANCE_LEVELS.map((level) => ({
            $and: [level === "sem_compra" ? { $or: [{ "importancia.nivel": "sem_compra" }, { importancia: null }] } : { "importancia.nivel": level }, late(level)],
        })),
    }
}

/** Selo do ciclo para os DTOs (carteira, ficha). */
export function visitCycleBadge(ultimaVisitaEm: Date | string | null | undefined, nivel: string | null | undefined, ciclo: VisitCycle, now: Date = new Date()): { vencida: boolean; nunca: boolean; vencidaHaDias: number | null } {
    const { vencida, nunca, vencidaHaDias } = visitCycleState(ultimaVisitaEm, nivel, ciclo, now)
    return { vencida, nunca, vencidaHaDias }
}
