"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { cn } from "@/lib/utils"
import { CAMPAIGN_STATUS_LABEL, type CampaignStatus } from "../../constants"

const STYLE: Record<CampaignStatus, string> = {
    rascunho: "border-default bg-neutral text-subtle",
    aguardando_aprovacao: "border-[color-mix(in_oklab,var(--sp-background-brand-bold)_25%,transparent)] bg-brand-subtlest text-brand",
    agendada: "border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning text-warning",
    em_disparo: "border-[color-mix(in_oklab,var(--sp-text-success)_35%,transparent)] bg-success text-success",
    pausada: "border-[color-mix(in_oklab,var(--sp-text-accent-orange)_35%,transparent)] bg-accent-orange-subtler text-accent-orange",
    ativa: "border-[color-mix(in_oklab,var(--sp-text-information)_35%,transparent)] bg-information text-information",
    concluida: "border-default bg-neutral text-subtle",
    abortada: "border-[color-mix(in_oklab,var(--sp-text-danger)_35%,transparent)] bg-danger text-danger",
}

const DOT: Record<CampaignStatus, string> = {
    rascunho: "bg-neutral-bold",
    aguardando_aprovacao: "bg-brand-bold",
    agendada: "bg-warning-bold",
    em_disparo: "bg-success-bold",
    pausada: "bg-accent-orange-bolder",
    ativa: "bg-information-bold",
    concluida: "bg-neutral-bold",
    abortada: "bg-danger-bold",
}

/** Selo do status da campanha: ponto colorido (pulsando em disparo) e troca animada. */
export function CampaignStatusPill({ status, className }: { status: CampaignStatus; className?: string }) {
    const reduceMotion = useReducedMotion()
    return (
        <AnimatePresence mode="wait" initial={false}>
            <motion.span
                key={status}
                data-status={status}
                initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reduceMotion ? undefined : { opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.15 }}
                className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none", STYLE[status], className)}
            >
                <span className="relative flex h-1.5 w-1.5" aria-hidden>
                    {status === "em_disparo" && !reduceMotion && (
                        <motion.span
                            className={cn("absolute inline-flex h-full w-full rounded-full", DOT[status])}
                            animate={{ scale: [1, 2.4], opacity: [0.7, 0] }}
                            transition={{ duration: 1.4, repeat: Infinity, ease: "easeOut" }}
                        />
                    )}
                    <span className={cn("relative inline-flex h-1.5 w-1.5 rounded-full", DOT[status])} />
                </span>
                {CAMPAIGN_STATUS_LABEL[status]}
            </motion.span>
        </AnimatePresence>
    )
}
