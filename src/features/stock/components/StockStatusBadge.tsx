"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Clock } from "lucide-react"
import { StatusBadge, type StatusTone } from "@/components/crm/status-badge"
import { DURATION } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { STALE_LABEL, STOCK_STATUS_LABELS, type StockStatus } from "../constants"

const TONES: Record<StockStatus, StatusTone> = { disponivel: "success", baixo: "warning", sem_estoque: "danger", sem_informacao: "neutral" }

/** Selo da situação do estoque e, junto, "Desatualizado" (mais de 24 h sem atualização). A troca de situação é animada. */
export function StockStatusBadge({ situacao, desatualizado = false, className }: { situacao: StockStatus; desatualizado?: boolean; className?: string }) {
    const reduce = useReducedMotion()
    const motionProps = reduce ? {} : { initial: { opacity: 0, scale: 0.9 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.9 }, transition: { duration: DURATION.fast } }
    return (
        <span className={cn("inline-flex flex-wrap items-center gap-1", className)}>
            <AnimatePresence mode="popLayout" initial={false}>
                <motion.span key={situacao} {...motionProps} className="inline-flex">
                    <StatusBadge tone={TONES[situacao]}>{STOCK_STATUS_LABELS[situacao]}</StatusBadge>
                </motion.span>
                {desatualizado && (
                    <motion.span key="desatualizado" {...motionProps} className="inline-flex">
                        <StatusBadge tone="warning" title="Sem atualização há mais de 24 horas">
                            <Clock className="h-3 w-3" aria-hidden />
                            {STALE_LABEL}
                        </StatusBadge>
                    </motion.span>
                )}
            </AnimatePresence>
        </span>
    )
}
