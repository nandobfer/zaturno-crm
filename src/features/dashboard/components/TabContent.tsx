"use client"

import type { ReactNode } from "react"
import type { UseQueryResult } from "@tanstack/react-query"
import type { LucideIcon } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { motion } from "framer-motion"
import { HelpCircle } from "lucide-react"
import { fadeUp } from "@/components/motion/presets"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

interface TabContentProps<T> {
    query: Pick<UseQueryResult<T>, "data" | "isLoading" | "isError" | "refetch">
    label: string
    isEmpty?: (data: T) => boolean
    empty?: { icon?: LucideIcon; title: string; description?: string }
    children: (data: T) => ReactNode
}

/** Carregamento, erro (com tentar novamente) e vazio próprios de cada aba (FR-071). */
export function TabContent<T>({ query, label, isEmpty, empty, children }: TabContentProps<T>) {
    if (query.isLoading) return <TabSkeleton label={label} />
    if (query.isError || query.data === undefined) {
        return <ErrorState title={`Não foi possível carregar ${label}`} onRetry={() => void query.refetch()} />
    }
    if (empty && isEmpty?.(query.data)) return <EmptyState icon={empty.icon} title={empty.title} description={empty.description} />
    return <>{children(query.data)}</>
}

export function TabSkeleton({ label }: { label: string }) {
    return (
        <div aria-busy="true" aria-label={`Carregando ${label}`} className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                {Array.from({ length: 4 }, (_, index) => (
                    <Skeleton key={index} className="h-[84px] rounded-md" />
                ))}
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
                <Skeleton className="h-64 rounded-lg" />
                <Skeleton className="h-64 rounded-lg" />
            </div>
        </div>
    )
}

/**
 * Bloco de uma aba (card do sistema): título, descrição, "?" com a regra do número e ação
 * opcional. Entra com fade-up (Framer Motion); os blocos de uma aba entram em sequência.
 */
export function Section({ title, description, info, action, className, children }: { title: string; description?: string; info?: string; action?: ReactNode; className?: string; children: ReactNode }) {
    return (
        <motion.section variants={fadeUp} initial="hidden" animate="visible" aria-label={title} className={cn("relative min-w-0 rounded-lg border bg-card p-4 shadow-sm", className)}>
            <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                        {title}
                        {info && (
                            <TooltipProvider delayDuration={150}>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <button type="button" className="rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Sobre: ${title}`}>
                                        <HelpCircle className="h-3.5 w-3.5" aria-hidden />
                                    </button>
                                </TooltipTrigger>
                                <TooltipContent className="max-w-[280px] text-xs">{info}</TooltipContent>
                            </Tooltip>
                            </TooltipProvider>
                        )}
                    </h3>
                    {description && <p className="text-xs text-muted-foreground">{description}</p>}
                </div>
                {action}
            </header>
            {children}
        </motion.section>
    )
}

/** Mensagem curta dentro de um bloco sem dados (o bloco continua no lugar). */
export function SectionEmpty({ children }: { children: ReactNode }) {
    return <p className="py-8 text-center text-xs text-muted-foreground">{children}</p>
}
