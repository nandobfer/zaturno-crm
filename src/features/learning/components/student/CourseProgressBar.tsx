"use client"

import { motion, useReducedMotion } from "framer-motion"

interface CourseProgressBarProps {
    percent: number
    label: string
}

/** Barra de progresso do curso (0–100); a largura anima entre valores, respeitando movimento reduzido. */
export function CourseProgressBar({ percent, label }: CourseProgressBarProps) {
    const reduceMotion = useReducedMotion()
    const value = Math.min(100, Math.max(0, percent))
    return (
        <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} className="h-2 w-full overflow-hidden rounded-circle bg-neutral">
            <motion.div
                className="h-full rounded-circle bg-brand-bold"
                initial={false}
                animate={{ width: `${value}%` }}
                transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }}
            />
        </div>
    )
}
