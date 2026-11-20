"use client"

import type { ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { AlertTriangle } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { cn } from "@/lib/utils"

/** Linha rótulo: valor de uma seção do resumo. */
export function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="grid gap-1 border-b py-2.5 text-sm last:border-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-foreground">{children}</dd>
        </div>
    )
}

/** Lista de chips somente leitura (mesmo visual dos chips escolhidos, sem "X"). */
export function ReadOnlyChips({ items, empty = "—", "aria-label": ariaLabel }: { items: readonly string[]; empty?: string; "aria-label"?: string }) {
    const reduceMotion = useReducedMotion()
    if (items.length === 0) return <span className="text-muted-foreground">{empty}</span>
    return (
        <ul aria-label={ariaLabel} className="flex flex-wrap gap-1.5">
            <AnimatePresence initial={false}>
                {items.map((item) => (
                    <motion.li
                        key={item}
                        initial={reduceMotion ? false : { opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={reduceMotion ? undefined : { opacity: 0, scale: 0.85 }}
                        transition={{ duration: 0.15 }}
                        className="inline-flex max-w-full items-center rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary"
                    >
                        <span className="truncate">{item}</span>
                    </motion.li>
                ))}
            </AnimatePresence>
        </ul>
    )
}

/** Aviso de item faltando no resumo (ex.: nenhuma oferta escolhida). */
export function MissingNotice({ children }: { children: ReactNode }) {
    return (
        <p className="flex items-center gap-1.5 text-sm text-warning">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> {children}
        </p>
    )
}

/** "Editar" no canto da seção: leva à etapa correspondente do assistente. */
export function EditStepButton({ label, onClick }: { label: string; onClick?: () => void }) {
    if (!onClick) return null
    return (
        <Button appearance="subtle" size="sm" iconBefore="pencil" onClick={onClick} aria-label={`Editar ${label}`} className="shrink-0">
            Editar
        </Button>
    )
}

/** Variantes da entrada em cascata das seções do resumo. */
export const summaryContainer = { hidden: {}, visible: { transition: { staggerChildren: 0.04 } } } as const
export const summaryItem = { hidden: { opacity: 0, y: 8 }, visible: { opacity: 1, y: 0, transition: { duration: 0.2, ease: "easeOut" } } } as const

/** Item da cascata (sem animação com movimento reduzido). */
export function SummaryItem({ children, className }: { children: ReactNode; className?: string }) {
    return (
        <motion.div variants={summaryItem} className={cn("min-w-0", className)}>
            {children}
        </motion.div>
    )
}
