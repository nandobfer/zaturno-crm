"use client"

import type { ReactNode } from "react"
import { motion } from "framer-motion"
import { fadeUp } from "@/components/motion/presets"
import { cn } from "@/lib/zaturno/utils"

interface StatusPillProps {
    /** Classes de borda/fundo (tokens do DS, ex.: `bg-success`). */
    badgeClassName: string
    /** Classe da cor do texto e do ponto (ex.: `text-success`). */
    toneClassName: string
    /** Dica (no `title` e para leitores de tela). */
    hint: string
    children: ReactNode
    className?: string
}

/** Cápsula de situação com ponto colorido e dica (situação de compra, importância do cliente). Entra com `fadeUp`. */
export function StatusPill({ badgeClassName, toneClassName, hint, children, className }: StatusPillProps) {
    return (
        <motion.span variants={fadeUp} initial="hidden" animate="visible" title={hint} className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium", badgeClassName, toneClassName, className)}>
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
            {children}
            <span className="sr-only">. {hint}</span>
        </motion.span>
    )
}
