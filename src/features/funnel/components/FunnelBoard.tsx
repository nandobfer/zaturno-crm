"use client"

import { useEffect, useState } from "react"
import {
    closestCorners,
    DndContext,
    DragOverlay,
    KeyboardSensor,
    MouseSensor,
    TouchSensor,
    useSensor,
    useSensors,
    type DragEndEvent,
    type DragStartEvent,
} from "@dnd-kit/core"
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable"
import { ACTIVE_STAGES, type ActiveStage, type CreatableStage } from "../constants"
import type { FunnelDto, LeadCardDto } from "../types"
import { resolveDropTarget } from "../utils/drop-target"
import { FunnelColumn } from "./FunnelColumn"
import { LeadCardView, type LeadCardActions } from "./LeadCard"

interface FunnelBoardProps {
    board: FunnelDto
    canDrag: boolean
    actionsFor: (card: LeadCardDto) => LeadCardActions
    onMove: (leadId: string, target: { etapa: ActiveStage; antesDe: string | null; depoisDe: string | null }) => void
    onCreate?: (stage: CreatableStage) => void
}

/**
 * Kanban com dnd-kit (`DndContext` + `SortableContext` + `DragOverlay`) animado com Framer Motion
 * (padrão de `MarketStatusProducts` do Smart Desk): o card acompanha o cursor e os demais abrem
 * espaço; ao soltar, a resposta é otimista.
 */
export function FunnelBoard({ board, canDrag, actionsFor, onMove, onCreate }: FunnelBoardProps) {
    const [active, setActive] = useState<LeadCardDto | null>(null)
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    )

    useEffect(() => {
        if (!active) return
        const previous = document.body.style.cursor
        document.body.style.cursor = "grabbing"
        return () => {
            document.body.style.cursor = previous
        }
    }, [active])

    const onDragStart = (event: DragStartEvent) => {
        const id = String(event.active.id)
        setActive(ACTIVE_STAGES.flatMap((stage) => board.colunas[stage].cards).find((card) => card.id === id) ?? null)
    }

    const onDragEnd = (event: DragEndEvent) => {
        setActive(null)
        if (!event.over) return
        const overStage = (event.over.data.current as { etapa?: ActiveStage } | undefined)?.etapa
        const overId = String(event.over.id)
        const target = resolveDropTarget(board, String(event.active.id), overId.startsWith("column-") ? "" : overId, overId.startsWith("column-") ? overStage : undefined)
        if (target) onMove(String(event.active.id), target)
    }

    return (
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActive(null)}>
            <div className="grid min-w-[1100px] flex-1 grid-cols-4 gap-3">
                {ACTIVE_STAGES.map((stage) => (
                    <FunnelColumn key={stage} stage={stage} column={board.colunas[stage]} actionsFor={actionsFor} canDrag={canDrag} onCreate={onCreate} />
                ))}
            </div>
            <DragOverlay>
                {active ? (
                    <div className="pointer-events-none rotate-1 scale-105">
                        <LeadCardView card={active} dragging />
                    </div>
                ) : null}
            </DragOverlay>
        </DndContext>
    )
}
