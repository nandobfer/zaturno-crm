"use client"

import { AnimatePresence, motion } from "framer-motion"
import { CloudUpload, MapPinOff } from "lucide-react"
import { StatusBadge, type StatusTone } from "@/components/crm/status-badge"
import { cn } from "@/lib/utils"
import { PORTFOLIO_BADGE } from "@/features/portfolios/components/badges/PortfolioBadges"
import { VISIT_RESULT_LABELS, VISIT_STATUS_LABELS, type VisitResult, type VisitStatus } from "../constants"
import type { ClientVisitCycleDto } from "../types"
import { visitCycleLabel } from "../utils/visit-cycle"

/** Selos de Visitas (issue #51): status, resultado, ciclo ("Visita vencida"/"Nunca visitado") e "Aguardando envio". */

const STATUS_TONE: Record<VisitStatus, StatusTone> = {
    planejada: "info",
    em_andamento: "brand",
    realizada: "success",
    nao_realizada: "danger",
    sem_checkout: "warning",
    cancelada: "neutral",
}

export function VisitStatusBadge({ status }: { status: VisitStatus }) {
    return (
        <StatusBadge tone={STATUS_TONE[status]} data-testid="visit-status">
            {VISIT_STATUS_LABELS[status]}
        </StatusBadge>
    )
}

const RESULT_TONE: Record<VisitResult, StatusTone> = { venda: "success", proposta: "brand", sem_venda: "neutral", ausente: "warning" }

export function VisitResultBadge({ resultado }: { resultado: VisitResult }) {
    return <StatusBadge tone={RESULT_TONE[resultado]}>{VISIT_RESULT_LABELS[resultado]}</StatusBadge>
}

export function VisitCycleBadge({ ciclo }: { ciclo: ClientVisitCycleDto | null | undefined }) {
    const label = visitCycleLabel(ciclo)
    if (!label) return null
    return (
        <span className={cn(PORTFOLIO_BADGE, "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300")} title={label} data-testid="visit-cycle-badge">
            <MapPinOff className="h-3 w-3 shrink-0" aria-hidden />
            <span className="truncate">{label}</span>
        </span>
    )
}

/** "Aguardando envio": registro guardado no aparelho (sem internet), com entrada e saída animadas. */
export function PendingSyncBadge({ show, className }: { show: boolean; className?: string }) {
    return (
        <AnimatePresence initial={false}>
            {show && (
                <motion.span
                    key="pending"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{ duration: 0.18 }}
                    className={cn("inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:bg-sky-900/30 dark:text-sky-300", className)}
                    data-testid="pending-sync"
                >
                    <CloudUpload className="h-3 w-3" aria-hidden /> Aguardando envio
                </motion.span>
            )}
        </AnimatePresence>
    )
}
