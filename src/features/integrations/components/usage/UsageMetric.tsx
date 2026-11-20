"use client"

import type { ReactNode } from "react"
import { motion } from "framer-motion"
import { cardMotion } from "@/features/integrations/components/detail/draft"

/** Cartão de total das abas Consumo (entrada escalonada pelo `index`). */
export function UsageMetric({ label, index, children }: { label: string; index: number; children: ReactNode }) {
    return (
        <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: index * 0.04 }} className="rounded-lg border bg-muted/30 p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-2 break-words text-lg font-semibold tabular-nums">{children}</p>
        </motion.div>
    )
}
