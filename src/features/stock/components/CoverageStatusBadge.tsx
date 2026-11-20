"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { StatusBadge, type StatusTone } from "@/components/crm/status-badge"
import { DURATION } from "@/components/motion/presets"
import { coverageLabel, type CoverageStatus } from "../utils/stock-coverage"

const TONES: Record<CoverageStatus["situacao"], StatusTone> = { cobre: "success", parcial: "warning", nao_cobre: "danger", sem_historico: "neutral" }

/** Situação da cobertura do estoque (Cobre, Cobre parcialmente, Não cobre, Sem histórico), com a troca animada. */
export function CoverageStatusBadge({ status }: { status: CoverageStatus }) {
    const reduce = useReducedMotion()
    const label = coverageLabel(status)
    return (
        <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={label} initial={reduce ? false : { opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={reduce ? undefined : { opacity: 0, scale: 0.9 }} transition={{ duration: DURATION.fast }} className="inline-flex">
                <StatusBadge tone={TONES[status.situacao]}>{label}</StatusBadge>
            </motion.span>
        </AnimatePresence>
    )
}
