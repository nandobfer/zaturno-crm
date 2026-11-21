"use client"

import { motion, useReducedMotion } from "framer-motion"
import { cn } from "@/lib/utils"

interface DispatchProgressBarProps {
    total: number
    enviados: number
    falhas: number
    className?: string
}

/** Barra do disparo: enviados (primária) e falhas (destrutiva) sobre o total, com largura animada. */
export function DispatchProgressBar({ total, enviados, falhas, className }: DispatchProgressBarProps) {
    const reduceMotion = useReducedMotion()
    const pct = (value: number) => (total > 0 ? Math.min(100, (value / total) * 100) : 0)
    const transition = { duration: reduceMotion ? 0 : 0.3, ease: "easeOut" as const }
    return (
        <div
            role="progressbar"
            aria-label="Progresso do disparo"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={enviados + falhas}
            className={cn("flex h-2 w-full overflow-hidden rounded-full bg-muted", className)}
        >
            <motion.div className="h-full bg-primary" initial={false} animate={{ width: `${pct(enviados)}%` }} transition={transition} />
            <motion.div className="h-full bg-destructive" initial={false} animate={{ width: `${pct(falhas)}%` }} transition={transition} />
        </div>
    )
}
