"use client"

import { motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { fadeUp } from "@/components/motion/presets"
import { getColor } from "@/lib/constants/color-palette"
import { cn } from "@/lib/utils"
import { NO_CLASS_LABEL, REPURCHASE_LABELS, type RepurchaseStatus } from "../constants"

/** Selos do Agente Classificador: classe (cor da paleta, com a nota) e situação de recompra. */

export function ClassificadorClassBadge({ classe, nota, size = "md", className }: { classe: { nome: string; cor: string } | null; nota?: number | null; size?: "sm" | "md"; className?: string }) {
    const color = getColor(classe?.cor ?? "cinza")
    const label = classe?.nome ?? NO_CLASS_LABEL
    return (
        <motion.span
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            title={nota !== null && nota !== undefined ? `Classe ${label} · nota ${nota} de 100` : `Classe: ${label}`}
            className={cn("inline-flex shrink-0 items-center gap-1 rounded-full font-medium", size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs", classe ? color.chipClassName : "bg-muted text-muted-foreground", className)}
        >
            {label}
            {nota !== null && nota !== undefined && <span className="tabular-nums opacity-80">· {nota}</span>}
        </motion.span>
    )
}

const REPURCHASE_TONE: Record<RepurchaseStatus, string> = {
    sem_ciclo: "border-[color-mix(in_oklab,var(--sp-text-subtle)_25%,transparent)] bg-neutral text-subtle",
    aguardando: "border-[color-mix(in_oklab,var(--sp-text-information)_35%,transparent)] bg-information text-information",
    momento: "border-[color-mix(in_oklab,var(--sp-text-success)_35%,transparent)] bg-success text-success",
    atrasado: "border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning text-warning",
}

export function RepurchaseBadge({ status, size = "md", className }: { status: RepurchaseStatus; size?: "sm" | "md"; className?: string }) {
    return (
        <motion.span variants={fadeUp} initial="hidden" animate="visible" className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border font-medium", size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs", REPURCHASE_TONE[status], className)}>
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
            {REPURCHASE_LABELS[status]}
        </motion.span>
    )
}

export const formatPredicted = (iso: string) => format(new Date(iso), "dd/MM/yyyy", { locale: ptBR })
