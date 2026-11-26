"use client"

import { AnimatePresence, motion } from "framer-motion"
import type { ScrollEdges } from "@/hooks/useScrollEdges"
import { cn } from "@/lib/zaturno/utils"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

/**
 * Degradês nas bordas de uma faixa rolável na horizontal (`useScrollEdges`): avisam que há mais opções para os lados.
 * O pai precisa ser `relative`; `className` ajusta o raio das bordas ao contêiner.
 */
export function ScrollEdgeFades({ edges, className }: { edges: ScrollEdges; className?: string }) {
    return (
        <AnimatePresence initial={false}>
            {edges.start && (
                <motion.span key="start" {...fade} aria-hidden data-edge="start" className={cn("pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[var(--sp-background-neutral)] to-transparent", className)} />
            )}
            {edges.end && (
                <motion.span key="end" {...fade} aria-hidden data-edge="end" className={cn("pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--sp-background-neutral)] to-transparent", className)} />
            )}
        </AnimatePresence>
    )
}
