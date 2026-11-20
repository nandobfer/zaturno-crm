"use client"

import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useVirtualizer } from "@tanstack/react-virtual"
import { listContainer, listItem } from "@/components/motion/presets"

const VIRTUALIZE_ABOVE = 50
const ROW_GAP = 12

interface CatalogCardGridProps<T> {
    items: T[]
    getKey: (item: T) => string
    renderItem: (item: T) => ReactNode
    /** Altura estimada de um card (px) para a virtualização. */
    estimateHeight: number
    /** Largura mínima de coluna (px): 1 a 3 colunas conforme o espaço. */
    minColumnWidth?: number
    maxColumns?: number
    "aria-label": string
}

/**
 * Colunas pela largura, medidas ANTES da primeira pintura (`null` até lá): os cards já nascem na
 * coluna certa. Começar em 1 e trocar depois fazia o `layout` deslizar um card sobre o outro (#78).
 */
function useColumns(ref: React.RefObject<HTMLDivElement | null>, minColumnWidth: number, maxColumns: number) {
    const [columns, setColumns] = useState<number | null>(null)
    useLayoutEffect(() => {
        const element = ref.current
        if (!element) return
        const fit = (width: number) => setColumns(Math.max(1, Math.min(maxColumns, Math.floor((width + ROW_GAP) / (minColumnWidth + ROW_GAP)))))
        fit(element.getBoundingClientRect().width)
        if (typeof ResizeObserver === "undefined") return
        const observer = new ResizeObserver(([entry]) => fit(entry?.contentRect.width ?? 0))
        observer.observe(element)
        return () => observer.disconnect()
    }, [ref, minColumnWidth, maxColumns])
    return columns
}

/**
 * Grade de cards do catálogo: animada (entrada em cascata, saída) até 50 itens; acima disso,
 * virtualizada por linhas (TanStack Virtual) dentro de uma área com rolagem própria.
 */
export function CatalogCardGrid<T>({ items, getKey, renderItem, estimateHeight, minColumnWidth = 340, maxColumns = 3, ...aria }: CatalogCardGridProps<T>) {
    const containerRef = useRef<HTMLDivElement>(null)
    const scrollRef = useRef<HTMLDivElement>(null)
    const measured = useColumns(containerRef, minColumnWidth, maxColumns)
    const columns = measured ?? 1
    // Movimento reduzido: os cards aparecem direto, sem nem o fade (#78).
    const reduceMotion = useReducedMotion()
    const virtual = items.length > VIRTUALIZE_ABOVE
    const rows = Math.ceil(items.length / columns)
    const virtualizer = useVirtualizer({
        count: virtual ? rows : 0,
        getScrollElement: () => scrollRef.current,
        estimateSize: () => estimateHeight + ROW_GAP,
        overscan: 4,
    })
    const gridStyle = {
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
    }

    return (
        <div ref={containerRef} aria-label={aria["aria-label"]} role="list">
            {virtual ? (
                <div ref={scrollRef} className="max-h-[calc(100vh-260px)] min-h-[320px] overflow-y-auto pr-1">
                    <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
                        {virtualizer.getVirtualItems().map((row) => (
                            <div
                                key={row.key}
                                data-index={row.index}
                                ref={virtualizer.measureElement}
                                className="absolute left-0 top-0 grid w-full gap-3 pb-3"
                                style={{
                                    ...gridStyle,
                                    transform: `translateY(${row.start}px)`,
                                }}
                            >
                                {items.slice(row.index * columns, row.index * columns + columns).map((item) => (
                                    <div key={getKey(item)} role="listitem">
                                        {renderItem(item)}
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                </div>
            ) : (
                <motion.div variants={listContainer} initial="hidden" animate="visible" className="grid gap-3" style={gridStyle}>
                    <AnimatePresence initial={false}>
                        {(measured === null ? [] : items).map((item) => (
                            <motion.div key={getKey(item)} role="listitem" variants={listItem} initial={reduceMotion ? false : "hidden"} animate="visible" exit="exit" layout="position" className="min-w-0">
                                {renderItem(item)}
                            </motion.div>
                        ))}
                    </AnimatePresence>
                </motion.div>
            )}
        </div>
    )
}
