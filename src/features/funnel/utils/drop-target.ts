import { arrayMove } from "@dnd-kit/sortable"
import { ACTIVE_STAGES, type ActiveStage } from "../constants"
import type { FunnelDto } from "../types"

/**
 * Converte o resultado do arrastar (card ativo + alvo) em `{ etapa, antesDe, depoisDe }` para a
 * API de mover. Alvo pode ser outro card (entra na posição dele) ou a coluna vazia/fundo (topo).
 */

export interface DropTarget {
    etapa: ActiveStage
    antesDe: string | null
    depoisDe: string | null
}

export function resolveDropTarget(board: FunnelDto, activeId: string, overId: string, overStage: ActiveStage | undefined): DropTarget | null {
    const sourceStage = ACTIVE_STAGES.find((stage) => board.colunas[stage].cards.some((card) => card.id === activeId))
    if (!sourceStage) return null
    const targetStage = overStage ?? ACTIVE_STAGES.find((stage) => board.colunas[stage].cards.some((card) => card.id === overId))
    if (!targetStage) return null

    const targetIds = board.colunas[targetStage].cards.map((card) => card.id)
    let finalIds: string[]
    if (sourceStage === targetStage) {
        const from = targetIds.indexOf(activeId)
        const to = targetIds.indexOf(overId)
        if (to === -1 || from === to) return null
        finalIds = arrayMove(targetIds, from, to)
    } else {
        const overIndex = targetIds.indexOf(overId)
        finalIds = [...targetIds]
        finalIds.splice(overIndex === -1 ? 0 : overIndex, 0, activeId)
    }
    const index = finalIds.indexOf(activeId)
    return { etapa: targetStage, depoisDe: finalIds[index - 1] ?? null, antesDe: finalIds[index + 1] ?? null }
}
