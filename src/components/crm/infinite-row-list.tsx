"use client"

import { useEffect, useRef, type ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useVirtualizer } from "@tanstack/react-virtual"
import { Spinner } from "@/components/zaturno/spinner"
import { cn } from "@/lib/zaturno/utils"

interface InfiniteRowListProps<T> {
    items: readonly T[]
    getKey: (item: T) => string
    renderRow: (item: T) => ReactNode
    /** Altura fixa de cada linha (px), usada pela virtualização; com `variableHeight`, só a estimativa. */
    rowHeight: number
    /** Linhas que mudam de altura (ex.: abrem para mostrar detalhes): a virtualização mede cada uma. */
    variableHeight?: boolean
    hasMore: boolean
    isFetchingMore: boolean
    onLoadMore: () => void
    /** Texto do rodapé enquanto busca a próxima página. */
    loadingMoreText?: string
    className?: string
    "data-testid"?: string
}

const VIRTUALIZE_ABOVE = 50

/**
 * Lista com rolagem infinita das telas de clientes: acima de 50 itens usa virtualização (TanStack
 * Virtual); abaixo disso, as linhas entram escalonadas e saem com animação (Framer Motion,
 * respeitando movimento reduzido). Pede a próxima página perto do fim.
 */
export function InfiniteRowList<T>({ items, getKey, renderRow, rowHeight, variableHeight = false, hasMore, isFetchingMore, onLoadMore, loadingMoreText = "Carregando mais...", className, ...rest }: InfiniteRowListProps<T>) {
    const scrollRef = useRef<HTMLDivElement>(null)
    const reduceMotion = useReducedMotion()
    const virtualize = items.length > VIRTUALIZE_ABOVE
    const virtualizer = useVirtualizer({ count: items.length, getScrollElement: () => scrollRef.current, estimateSize: () => rowHeight, getItemKey: (index) => getKey(items[index]!), overscan: 8 })
    const virtualItems = virtualizer.getVirtualItems()
    const lastIndex = virtualize ? (virtualItems[virtualItems.length - 1]?.index ?? 0) : items.length - 1

    useEffect(() => {
        if (hasMore && !isFetchingMore && lastIndex >= items.length - 10) onLoadMore()
    }, [hasMore, isFetchingMore, lastIndex, items.length, onLoadMore])

    return (
        <div ref={scrollRef} className={cn("max-h-[calc(100vh-360px)] min-h-[240px] overflow-y-auto", className)} data-testid={rest["data-testid"]}>
            {virtualize ? (
                <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
                    {virtualItems.map((virtual) => {
                        const item = items[virtual.index]!
                        return (
                            <div
                                key={getKey(item)}
                                ref={variableHeight ? virtualizer.measureElement : undefined}
                                data-index={virtual.index}
                                style={{ position: "absolute", top: 0, left: 0, right: 0, height: variableHeight ? undefined : rowHeight, transform: `translateY(${virtual.start}px)` }}
                            >
                                {renderRow(item)}
                            </div>
                        )
                    })}
                </div>
            ) : (
                <AnimatePresence>
                    {items.map((item, index) => (
                        <motion.div
                            key={getKey(item)}
                            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -16, transition: { duration: 0.18 } }}
                            transition={{ duration: 0.2, delay: Math.min(index, 10) * 0.02 }}
                            style={variableHeight ? undefined : { height: rowHeight }}
                        >
                            {renderRow(item)}
                        </motion.div>
                    ))}
                </AnimatePresence>
            )}
            {isFetchingMore && (
                <p className="flex items-center justify-center gap-2 py-3 text-xs text-subtlest">
                    <Spinner size="sm" label="" /> {loadingMoreText}
                </p>
            )}
        </div>
    )
}
