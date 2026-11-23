import { arrayMove } from "@dnd-kit/sortable"
import type { LeadStage } from "../constants"
import type { FunnelDto } from "../types"

/**
 * Converte o resultado do arrastar (card ativo + alvo) em `{ etapa, antesDe, depoisDe }` para a
 * API de mover. Alvo pode ser outro card (entra na posição dele) ou a coluna vazia/fundo (topo).
 * As colunas são as do quadro da empresa (ZC-29), pela chave.
 */

export interface DropTarget {
    etapa: LeadStage
    antesDe: string | null
    depoisDe: string | null
}

export function resolveDropTarget(board: FunnelDto, activeId: string, overId: string, overStage: LeadStage | undefined): DropTarget | null {
    const stages = Object.keys(board.colunas)
    const sourceStage = stages.find((stage) => board.colunas[stage].cards.some((card) => card.id === activeId))
    if (!sourceStage) return null
    const targetStage = overStage && Object.hasOwn(board.colunas, overStage) ? overStage : stages.find((stage) => board.colunas[stage].cards.some((card) => card.id === overId))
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
