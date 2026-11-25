"use client"

import { useEffect, useState } from "react"
import {
    closestCenter,
    DndContext,
    DragOverlay,
    KeyboardSensor,
    MouseSensor,
    pointerWithin,
    rectIntersection,
    TouchSensor,
    useSensor,
    useSensors,
    type CollisionDetection,
    type DragEndEvent,
    type DragStartEvent,
} from "@dnd-kit/core"
import { arrayMove, horizontalListSortingStrategy, sortableKeyboardCoordinates, SortableContext } from "@dnd-kit/sortable"
import { motion } from "framer-motion"
import { Plus } from "lucide-react"
import { guideTarget } from "@/features/guides/catalog/targets"
import { mergeVisibleOrder, type FunnelBoardDto, type FunnelColumnDto } from "../board"
import type { FunnelDto, LeadCardDto } from "../types"
import { resolveDropTarget } from "../utils/drop-target"
import { KANBAN_BOARD_CLASS, KANBAN_CARD_DRAG_CLASS, KANBAN_COLUMN_DRAG_CLASS, KANBAN_NEW_COLUMN_CLASS, kanbanCardDragStyle, kanbanColumnDragStyle } from "./board-layout"
import { COLUMN_SORT_PREFIX, FunnelColumn } from "./FunnelColumn"
import { LeadCardView, type LeadCardActions } from "./LeadCard"
import { LeadCardDisplayProvider } from "./card/lead-card-display"

interface FunnelBoardProps {
    /** Configuração do quadro da empresa (nomes, ordem, automações). */
    config: FunnelBoardDto
    /** Colunas visíveis, na ordem da configuração. */
    stages: FunnelColumnDto[]
    board: FunnelDto
    canDrag: boolean
    canConfigure: boolean
    actionsFor: (card: LeadCardDto) => LeadCardActions
    onMove: (leadId: string, target: { etapa: string; antesDe: string | null; depoisDe: string | null }) => void
    onCreate?: (stage: string) => void
    /** Nova ordem COMPLETA das colunas do kanban (as ocultas mantêm a posição). */
    onReorder: (ordem: string[]) => void
    onEditColumn: (column: FunnelColumnDto) => void
    onDeleteColumn: (column: FunnelColumnDto) => void
    onCreateAfter: (afterKey: string | null) => void
}

const NO_FIELDS: NonNullable<FunnelDto["camposCard"]> = []

/** Detecção de colisão do Opex: colunas por centro, cards pela área do ponteiro. */
const collisionDetection: CollisionDetection = (args) => {
    const draggingColumn = String(args.active.id).startsWith(COLUMN_SORT_PREFIX)
    const containers = args.droppableContainers.filter((container) => String(container.id).startsWith(COLUMN_SORT_PREFIX) === draggingColumn)
    if (draggingColumn) return closestCenter({ ...args, droppableContainers: containers })
    const within = pointerWithin({ ...args, droppableContainers: containers })
    if (within.length) return within
    const rects = rectIntersection({ ...args, droppableContainers: containers })
    if (rects.length) return rects
    return closestCenter({ ...args, droppableContainers: containers })
}

/**
 * Kanban com dnd-kit (`DndContext` + `SortableContext` + `DragOverlay`) animado com Framer Motion:
 * o card acompanha o cursor e os demais abrem espaço; ao soltar, a resposta é otimista. Arrastar a
 * alça do cabeçalho reordena a COLUNA (ZC-29, como o quadro de tarefas do Opex). ZC-33: o quadro
 * ocupa a altura útil e as colunas esticam até ela, todas com a mesma altura.
 */
export function FunnelBoard({ config, stages, board, canDrag, canConfigure, actionsFor, onMove, onCreate, onReorder, onEditColumn, onDeleteColumn, onCreateAfter }: FunnelBoardProps) {
    const [active, setActive] = useState<LeadCardDto | null>(null)
    const [draggingColumn, setDraggingColumn] = useState<string | null>(null)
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
        if (id.startsWith(COLUMN_SORT_PREFIX)) {
            setDraggingColumn(id.slice(COLUMN_SORT_PREFIX.length))
            return
        }
        setActive(Object.values(board.colunas).flatMap((column) => column.cards).find((card) => card.id === id) ?? null)
    }

    const finishColumnDrag = (event: DragEndEvent) => {
        const fromKey = String(event.active.id).slice(COLUMN_SORT_PREFIX.length)
        const overId = event.over ? String(event.over.id) : ""
        if (!overId.startsWith(COLUMN_SORT_PREFIX)) return
        const toKey = overId.slice(COLUMN_SORT_PREFIX.length)
        if (fromKey === toKey) return
        const visible = stages.map((stage) => stage.key)
        const from = visible.indexOf(fromKey)
        const to = visible.indexOf(toKey)
        if (from === -1 || to === -1) return
        onReorder(mergeVisibleOrder(config.ordem, arrayMove(visible, from, to)))
    }

    const onDragEnd = (event: DragEndEvent) => {
        setActive(null)
        setDraggingColumn(null)
        if (String(event.active.id).startsWith(COLUMN_SORT_PREFIX)) {
            finishColumnDrag(event)
            return
        }
        if (!event.over) return
        const overId = String(event.over.id)
        if (overId.startsWith(COLUMN_SORT_PREFIX)) return
        const overStage = (event.over.data.current as { etapa?: string } | undefined)?.etapa
        const target = resolveDropTarget(board, String(event.active.id), overId.startsWith("column-") ? "" : overId, overId.startsWith("column-") ? overStage : undefined)
        if (target) onMove(String(event.active.id), target)
    }

    return (
        <LeadCardDisplayProvider fields={board.camposCard ?? NO_FIELDS}>
            <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => (setActive(null), setDraggingColumn(null))}>
                <div className={KANBAN_BOARD_CLASS} data-testid="funnel-columns">
                    <SortableContext items={stages.map((stage) => `${COLUMN_SORT_PREFIX}${stage.key}`)} strategy={horizontalListSortingStrategy}>
                        {stages.map((stage, index) => (
                            <FunnelColumn
                                key={stage.key}
                                board={config}
                                column={stage}
                                state={board.colunas[stage.key] ?? { cards: [], total: 0, emCotacao: 0 }}
                                actionsFor={actionsFor}
                                canDrag={canDrag}
                                onCreate={onCreate}
                                canConfigure={canConfigure}
                                position={index}
                                total={stages.length}
                                onEdit={() => onEditColumn(stage)}
                                onMove={(direction) => {
                                    const visible = stages.map((item) => item.key)
                                    const from = visible.indexOf(stage.key)
                                    const to = from + direction
                                    if (from === -1 || to < 0 || to >= visible.length) return
                                    onReorder(mergeVisibleOrder(config.ordem, arrayMove(visible, from, to)))
                                }}
                                onDelete={() => onDeleteColumn(stage)}
                                onInsertAfter={() => onCreateAfter(stage.key)}
                            />
                        ))}
                    </SortableContext>
                    {canConfigure && (
                        <motion.button
                            type="button"
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => onCreateAfter(null)}
                            {...guideTarget("funil.nova-coluna")}
                            className={KANBAN_NEW_COLUMN_CLASS}
                        >
                            <Plus className="h-4 w-4" aria-hidden /> Nova coluna
                        </motion.button>
                    )}
                </div>
                <DragOverlay>
                    {active ? (
                        <div className={KANBAN_CARD_DRAG_CLASS} style={kanbanCardDragStyle()}>
                            <LeadCardView card={active} dragging />
                        </div>
                    ) : null}
                    {draggingColumn ? (
                        <div className={KANBAN_COLUMN_DRAG_CLASS} style={kanbanColumnDragStyle(config.colunas.find((item) => item.key === draggingColumn)?.cor)}>
                            <p className="truncate text-xs font-semibold">{config.colunas.find((item) => item.key === draggingColumn)?.nome}</p>
                        </div>
                    ) : null}
                </DragOverlay>
            </DndContext>
        </LeadCardDisplayProvider>
    )
}
