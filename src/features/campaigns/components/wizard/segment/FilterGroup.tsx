"use client"

import { useId, type ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ChevronDown, type LucideIcon } from "lucide-react"

interface FilterGroupProps {
    icon: LucideIcon
    title: string
    /** Resumo mostrado com o grupo fechado (o que está aplicado ou o padrão). */
    summary: string
    /** Filtros preenchidos no grupo. */
    count: number
    open: boolean
    onOpenChange: (open: boolean) => void
    children: ReactNode
}

/** Grupo de filtros do segmento que abre e fecha (#197): título, contador e, fechado, o resumo. */
export function FilterGroup({ icon: Icon, title, summary, count, open, onOpenChange, children }: FilterGroupProps) {
    const id = useId()
    const reduce = useReducedMotion()
    return (
        <section className="rounded-md border" aria-labelledby={`${id}-title`}>
            <button
                type="button"
                aria-expanded={open}
                aria-controls={`${id}-panel`}
                onClick={() => onOpenChange(!open)}
                className="flex w-full items-center gap-3 rounded-md px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary" aria-hidden>
                    <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                    <span id={`${id}-title`} className="block text-sm font-semibold">
                        {title}
                    </span>
                    {!open && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{summary}</span>}
                </span>
                {/* Contador à direita, ao lado da seta (como nas telas da issue). */}
                <AnimatePresence initial={false}>
                    {count > 0 && (
                        <motion.span
                            key="count"
                            initial={reduce ? false : { scale: 0.6, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={reduce ? undefined : { scale: 0.6, opacity: 0 }}
                            transition={{ duration: 0.15 }}
                            className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold tabular-nums text-primary-foreground"
                            aria-label={`${count} filtro${count === 1 ? "" : "s"} preenchido${count === 1 ? "" : "s"}`}
                        >
                            {count}
                        </motion.span>
                    )}
                </AnimatePresence>
                <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: reduce ? 0 : 0.2 }} className="text-muted-foreground" aria-hidden>
                    <ChevronDown className="h-4 w-4" />
                </motion.span>
            </button>
            <AnimatePresence initial={false}>
                {open && (
                    <motion.div
                        key="panel"
                        id={`${id}-panel`}
                        initial={reduce ? false : { height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={reduce ? undefined : { height: 0, opacity: 0 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        className="overflow-hidden"
                    >
                        <div className="space-y-4 border-t px-4 py-4">{children}</div>
                    </motion.div>
                )}
            </AnimatePresence>
        </section>
    )
}
