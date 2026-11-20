"use client"

import { useRef, useState, type CSSProperties, type ReactNode } from "react"
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type Modifier } from "@dnd-kit/core"
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { useVirtualizer } from "@tanstack/react-virtual"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"
import { Icon } from "@/components/zaturno/icons/icon"
import { Tooltip } from "@/components/zaturno/tooltip"

/** Só desloca na vertical (a lista é uma coluna). Identidade estável, fora do componente. */
const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 })
const MODIFIERS = [restrictToVerticalAxis]

/** Acima desta quantidade a lista é virtualizada (só as linhas visíveis ficam no DOM). */
export const VIRTUALIZE_ABOVE = 50

export interface DragHandleProps {
    /** Alça de arrastar pronta (botão com ícone e nome acessível). */
    handle: ReactNode
    isDragging: boolean
}

interface SortableListProps<T> {
    items: readonly T[]
    getId: (item: T) => string
    /** Lista completa de ids na nova ordem, depois de soltar. */
    onReorder: (ids: string[]) => void
    renderItem: (item: T, drag: DragHandleProps) => ReactNode
    /** Sem arrastar (ex.: com busca ou filtro ativos): a alça fica apagada e inerte. */
    disabled?: boolean
    /** Nome da lista para leitor de tela. */
    label: string
    /** Nome acessível da alça do item. */
    handleLabel: (item: T) => string
    /** Dica ao passar o mouse (ou focar com o teclado) na alça habilitada. Sem ela, a alça não tem dica. */
    handleTooltip?: string
    className?: string
    /** Quantidade a partir da qual a lista rola numa área própria e só desenha as linhas visíveis. */
    virtualizeAbove?: number
    /** Altura estimada de cada linha (px), com o espaço entre elas; a real é medida. */
    estimatedRowHeight?: number
}

interface VirtualRow {
    index: number
    top: number
    measure: (node: Element | null) => void
}

function Row<T>({ item, id, disabled, handleLabel, handleTooltip, renderItem, virtual }: { item: T; id: string; disabled: boolean; handleLabel: string; handleTooltip?: string; renderItem: SortableListProps<T>["renderItem"]; virtual?: VirtualRow }) {
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })
    const button = (
        <button
            ref={setActivatorNodeRef}
            type="button"
            disabled={disabled}
            aria-label={handleLabel}
            className={cn("flex size-8 shrink-0 touch-none items-center justify-center rounded-md text-subtle", disabled ? "cursor-not-allowed opacity-40" : "cursor-grab hover:bg-neutral-subtle active:cursor-grabbing")}
            {...(disabled ? {} : { ...attributes, ...listeners })}
        >
            <Icon name="grip-vertical" size="md" />
        </button>
    )
    const handle = handleTooltip && !disabled ? <Tooltip content={handleTooltip}>{button}</Tooltip> : button
    const style: CSSProperties = {
        transform: CSS.Transform.toString(transform),
        transition,
        ...(virtual ? { position: "absolute", top: virtual.top, left: 0, right: 0, paddingBottom: 8 } : {}),
    }
    return (
        <li
            ref={(node) => {
                setNodeRef(node)
                virtual?.measure(node)
            }}
            data-index={virtual?.index}
            style={style}
            className={cn("list-none", isDragging && "relative z-10 opacity-60")}
        >
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                {renderItem(item, { handle, isDragging })}
            </motion.div>
        </li>
    )
}

/**
 * Lista vertical que se reordena arrastando pela alça (dnd-kit; teclado: Espaço na alça e setas).
 * A lista é controlada: quem usa aplica a nova ordem (otimista) quando recebe `onReorder`.
 * Acima de `virtualizeAbove` itens (50) a lista vira uma área rolável virtualizada (TanStack Virtual): só as linhas
 * visíveis existem no DOM; arrastar continua valendo entre as linhas desenhadas (e rolando a área enquanto arrasta).
 */
export function SortableList<T>({ items, getId, onReorder, renderItem, disabled = false, label, handleLabel, handleTooltip, className, virtualizeAbove = VIRTUALIZE_ABOVE, estimatedRowHeight = 96 }: SortableListProps<T>) {
    const [activeId, setActiveId] = useState<string | null>(null)
    const scrollRef = useRef<HTMLDivElement>(null)
    const virtualized = items.length > virtualizeAbove
    const virtualizer = useVirtualizer({ count: virtualized ? items.length : 0, getScrollElement: () => scrollRef.current, estimateSize: () => estimatedRowHeight, overscan: 8 })
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    )
    const ids = items.map(getId)

    function onDragEnd(event: DragEndEvent) {
        setActiveId(null)
        const { active, over } = event
        if (!over || active.id === over.id) return
        const from = ids.indexOf(String(active.id))
        const to = ids.indexOf(String(over.id))
        if (from === -1 || to === -1) return
        onReorder(arrayMove(ids, from, to))
    }

    const activeItem = activeId ? items.find((item) => getId(item) === activeId) : undefined
    const row = (item: T, virtual?: VirtualRow) => <Row key={getId(item)} item={item} id={getId(item)} disabled={disabled} handleLabel={handleLabel(item)} handleTooltip={handleTooltip} renderItem={renderItem} virtual={virtual} />

    return (
        <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={MODIFIERS} onDragStart={(e) => setActiveId(String(e.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
            <SortableContext items={ids} strategy={verticalListSortingStrategy} disabled={disabled}>
                {virtualized ? (
                    <div ref={scrollRef} data-testid="sortable-scroll" className="max-h-[calc(100vh-22rem)] min-h-60 overflow-y-auto">
                        <ul aria-label={label} className={cn("relative m-0 list-none p-0", className)} style={{ height: virtualizer.getTotalSize() }}>
                            {virtualizer.getVirtualItems().map((virtual) => row(items[virtual.index]!, { index: virtual.index, top: virtual.start, measure: virtualizer.measureElement }))}
                        </ul>
                    </div>
                ) : (
                    <ul aria-label={label} className={cn("m-0 flex list-none flex-col gap-2 p-0", className)}>
                        {items.map((item) => row(item))}
                    </ul>
                )}
            </SortableContext>
            <DragOverlay>{activeItem ? <div className="pointer-events-none rounded-lg shadow-lg">{renderItem(activeItem, { handle: <span className="size-8" />, isDragging: true })}</div> : null}</DragOverlay>
        </DndContext>
    )
}
