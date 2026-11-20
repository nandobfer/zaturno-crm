"use client"

import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { DURATION, listContainer } from "@/components/motion/presets"
import { cn } from "@/lib/zaturno/utils"

export interface ExpandableListProps<T> {
    items: readonly T[]
    getKey: (item: T) => string
    /** Cada item já vem como `<li>` (ou `motion.li`). */
    renderItem: (item: T) => ReactNode
    /** Itens visíveis recolhida; acima disso aparece "Ver mais". */
    collapsed: number
    /** Itens visíveis expandida sem rolagem; acima disso, a lista rola por dentro. */
    max: number
    /** Nome dos itens para leitores de tela (ex.: "cotações"). */
    label: string
    className?: string
    /** Classes da própria lista (ex.: linha do tempo com `border-l pl-4`). */
    listClassName?: string
}

/** Quantos itens mostrar e se a lista rola por dentro (sem I/O; testável). */
export function expandableView(total: number, collapsed: number, max: number, expanded: boolean) {
    const canExpand = total > collapsed
    const visible = expanded && canExpand ? total : Math.min(total, collapsed)
    return { canExpand, visible, hidden: total - Math.min(total, collapsed), scroll: expanded && total > max }
}

/**
 * Lista com faixa mínima e máxima: até `collapsed` itens mostra tudo; acima, mostra `collapsed` e
 * "Ver mais (+N)". Expandida, mostra os itens; passando de `max`, a área fica com a altura de
 * `max` itens e rola por dentro. A altura anima com Framer Motion (respeita movimento reduzido).
 */
export function ExpandableList<T>({ items, getKey, renderItem, collapsed, max, label, className, listClassName }: ExpandableListProps<T>) {
    const reduced = useReducedMotion()
    const [expanded, setExpanded] = useState(false)
    const listRef = useRef<HTMLUListElement>(null)
    const [maxHeight, setMaxHeight] = useState<number | null>(null)
    const view = expandableView(items.length, collapsed, max, expanded)

    useLayoutEffect(() => {
        if (!view.scroll || !listRef.current) {
            setMaxHeight(null)
            return
        }
        const children = Array.from(listRef.current.children) as HTMLElement[]
        const last = children[max - 1]
        // `ul` é `relative`: o `offsetTop` dos itens já é medido a partir do topo da lista.
        if (last) setMaxHeight(last.offsetTop + last.offsetHeight)
    }, [view.scroll, max, items.length])

    return (
        <div className={cn("space-y-2", className)}>
            <motion.div
                animate={{ maxHeight: view.scroll && maxHeight ? maxHeight : "none" }}
                transition={{ duration: reduced ? 0 : DURATION.base }}
                className={cn(view.scroll && "overflow-y-auto pr-1")}
                data-scroll={view.scroll || undefined}
            >
                <motion.ul ref={listRef} variants={listContainer} initial="hidden" animate="visible" className={cn("relative space-y-2", listClassName)} aria-label={label}>
                    <AnimatePresence initial={false}>
                        {items.slice(0, view.visible).map((item) => (
                            <FragmentWithKey key={getKey(item)}>{renderItem(item)}</FragmentWithKey>
                        ))}
                    </AnimatePresence>
                </motion.ul>
            </motion.div>
            {view.canExpand && (
                <Button appearance="subtle" size="sm" fullWidth iconBefore={expanded ? "chevron-up" : "chevron-down"} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
                    {expanded ? "Ver menos" : `Ver mais (+${view.hidden})`}
                </Button>
            )}
        </div>
    )
}

function FragmentWithKey({ children }: { children: ReactNode }) {
    return <>{children}</>
}
