"use client"

import type { ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { CalendarCheck2, type LucideIcon } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { fadeUp } from "@/components/motion/presets"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { cn } from "@/lib/utils"

export type MyDayBlockState = "loading" | "error" | "empty" | "list"

interface MyDayBlockProps {
    id: string
    title: string
    description: string
    icon: LucideIcon
    state: MyDayBlockState
    /** Total exibido ao lado do título (animado). */
    count?: number
    errorTitle: string
    onRetry: () => void
    /** Ação no cabeçalho do bloco (ex.: "Abrir a Agenda"). */
    action?: ReactNode
    children?: ReactNode
    className?: string
}

const stateMotion = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

/** Casca de um bloco do Meu dia (issue #90): título com o total animado e os estados (carregando, erro, "Nada para hoje.", lista). */
export function MyDayBlock({ id, title, description, icon: Icon, state, count, errorTitle, onRetry, action, children, className }: MyDayBlockProps) {
    return (
        <motion.section variants={fadeUp} className={cn("flex min-w-0 flex-col rounded-md border bg-card", className)} aria-labelledby={`${id}-title`}>
            <header className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3">
                <div className="min-w-0">
                    <h2 id={`${id}-title`} className="flex items-center gap-2 text-sm font-semibold">
                        <Icon className="h-4 w-4 text-primary" aria-hidden />
                        {title}
                        {state === "list" && count !== undefined && (
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                                <AnimatedNumber value={count} />
                            </span>
                        )}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
                </div>
                {action}
            </header>
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={state} {...stateMotion} className="min-w-0 flex-1">
                    {state === "loading" && (
                        <div className="space-y-2 p-4" aria-busy="true" aria-label={`Carregando ${title.toLowerCase()}`}>
                            <Skeleton className="h-10 w-full" />
                            <Skeleton className="h-10 w-full" />
                            <Skeleton className="h-10 w-full" />
                        </div>
                    )}
                    {state === "error" && <ErrorState title={errorTitle} onRetry={onRetry} />}
                    {state === "empty" && <EmptyState icon={CalendarCheck2} title="Nada para hoje." className="py-10" />}
                    {state === "list" && children}
                </motion.div>
            </AnimatePresence>
        </motion.section>
    )
}
