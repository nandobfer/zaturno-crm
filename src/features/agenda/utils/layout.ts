import { AGENDA_END_HOUR, AGENDA_SLOT_MINUTES, AGENDA_START_HOUR } from "../constants"
import { minutesOf, timeOf } from "./brasilia-time"

/** Posição de um compromisso na grade: faixa (lado a lado quando se sobrepõem) e total de faixas do grupo. */
export interface BlockLayout {
    lane: number
    lanes: number
}

interface Timed {
    id: string
    inicio: string
    fim: string
}

/** Distribui os compromissos de um dia em faixas: os que se sobrepõem ficam lado a lado. */
export function layoutDay<T extends Timed>(items: readonly T[]): Map<string, BlockLayout> {
    const sorted = [...items].sort((a, b) => minutesOf(a.inicio) - minutesOf(b.inicio) || minutesOf(b.fim) - minutesOf(a.fim))
    const result = new Map<string, BlockLayout>()
    let group: Array<{ id: string; lane: number }> = []
    let laneEnds: number[] = []
    let groupEnd = -1
    const closeGroup = () => {
        const lanes = Math.max(1, laneEnds.length)
        for (const item of group) result.set(item.id, { lane: item.lane, lanes })
        group = []
        laneEnds = []
    }
    for (const item of sorted) {
        const start = minutesOf(item.inicio)
        const end = minutesOf(item.fim)
        if (start >= groupEnd) closeGroup()
        let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start)
        if (lane === -1) {
            lane = laneEnds.length
            laneEnds.push(end)
        } else laneEnds[lane] = end
        group.push({ id: item.id, lane })
        groupEnd = Math.max(groupEnd, end)
    }
    closeGroup()
    return result
}

/**
 * Novo horário depois de arrastar `deltaMinutes`: encaixa de 15 em 15 minutos, mantém a duração e
 * fica dentro da grade (6h–22h).
 */
export function shiftedSlot(inicio: string, fim: string, deltaMinutes: number): { inicio: string; fim: string } {
    const start = minutesOf(inicio)
    const duration = minutesOf(fim) - start
    const snapped = Math.round(deltaMinutes / AGENDA_SLOT_MINUTES) * AGENDA_SLOT_MINUTES
    const min = AGENDA_START_HOUR * 60
    const max = AGENDA_END_HOUR * 60 - duration
    const next = Math.max(min, Math.min(max, start + snapped))
    return { inicio: timeOf(next), fim: timeOf(next + duration) }
}

/** Maior fim permitido ao esticar: 22h, ou o fim já gravado quando ele passa da grade (nunca o encurta sozinho). */
function maxEndOf(fim: string): number {
    return Math.max(AGENDA_END_HOUR * 60, minutesOf(fim))
}

/**
 * Novo fim depois de esticar/encolher `deltaMinutes` pela borda inferior: passos de 15 minutos a
 * partir do fim atual, mínimo de 1 slot depois do início e até 22h. Sem passo inteiro, devolve o
 * próprio fim.
 */
export function resizedEnd(inicio: string, fim: string, deltaMinutes: number): string {
    const snapped = Math.round(deltaMinutes / AGENDA_SLOT_MINUTES) * AGENDA_SLOT_MINUTES
    if (snapped === 0) return fim
    const min = minutesOf(inicio) + AGENDA_SLOT_MINUTES
    const next = Math.max(min, Math.min(maxEndOf(fim), minutesOf(fim) + snapped))
    return timeOf(next)
}

/**
 * Altura contínua (sem degraus) do bloco enquanto a borda é arrastada `deltaPx`: entre a altura de
 * 1 slot (com o piso de `minPx`) e a altura até 22h.
 */
export function resizePreviewHeight(inicio: string, fim: string, deltaPx: number, hourPx: number, minPx = 20): number {
    const start = minutesOf(inicio)
    const base = ((minutesOf(fim) - start) / 60) * hourPx
    const min = Math.max(minPx, (AGENDA_SLOT_MINUTES / 60) * hourPx)
    const max = Math.max(min, ((maxEndOf(fim) - start) / 60) * hourPx)
    return Math.max(min, Math.min(max, base + deltaPx))
}

/** Horário (encaixado) a partir da posição vertical na grade. */
export function slotAt(offsetPx: number, hourPx: number): string {
    const minutes = AGENDA_START_HOUR * 60 + (offsetPx / hourPx) * 60
    const snapped = Math.floor(minutes / AGENDA_SLOT_MINUTES) * AGENDA_SLOT_MINUTES
    return timeOf(Math.max(AGENDA_START_HOUR * 60, Math.min(AGENDA_END_HOUR * 60 - AGENDA_SLOT_MINUTES, snapped)))
}
