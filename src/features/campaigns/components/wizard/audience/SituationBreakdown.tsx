"use client"

import { motion, useReducedMotion } from "framer-motion"
import { PURCHASE_STATUSES, type PurchaseStatus } from "@/features/clients/constants"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { cn } from "@/lib/utils"
import { STATUS_DOT as TONE } from "../segment/status-dot"

const LABEL: Record<PurchaseStatus, string> = { ativo: "Ativo", em_risco: "Em risco", inativo: "Inativo", sem_compra: "Sem compra" }

/** Bloco "Por situação" (#197): barra dividida e legenda com o público por situação de compra. */
export function SituationBreakdown({ data }: { data: Record<PurchaseStatus, number> }) {
    const reduce = useReducedMotion()
    const total = PURCHASE_STATUSES.reduce((sum, status) => sum + (data[status] ?? 0), 0)
    return (
        <div className="space-y-2">
            <h3 className="text-sm font-semibold">Por situação</h3>
            <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                {PURCHASE_STATUSES.map((status) => (
                    <motion.div key={status} className={cn("h-full", TONE[status])} initial={false} animate={{ width: total ? `${((data[status] ?? 0) / total) * 100}%` : "0%" }} transition={{ duration: reduce ? 0 : 0.3, ease: "easeOut" }} />
                ))}
            </div>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs" aria-label="Público por situação de compra">
                {PURCHASE_STATUSES.map((status) => (
                    <li key={status} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                            <span className={cn("h-2 w-2 rounded-full", TONE[status])} aria-hidden />
                            {LABEL[status]}
                        </span>
                        <AnimatedNumber value={data[status] ?? 0} className="font-mono tabular-nums" />
                    </li>
                ))}
            </ul>
        </div>
    )
}
