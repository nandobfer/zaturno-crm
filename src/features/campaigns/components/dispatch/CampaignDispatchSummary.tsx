"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { AlertTriangle, Clock, PauseCircle } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { cn } from "@/lib/utils"
import type { CampaignStatus } from "../../constants"
import type { CampaignDispatchDto } from "../../types"
import { DispatchProgressBar } from "./DispatchProgressBar"

const notice = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }
const chip = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none"
const warn = "border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning text-warning"
const pct = (part: number, total: number) => (total > 0 ? Math.min(100, Math.round((part / total) * 100)) : 0)

/** Resumo do disparo no card da campanha: progresso animado, entregas, respostas, leads e avisos do motor de disparo. */
export function CampaignDispatchSummary({ dispatch, status, className }: { dispatch: CampaignDispatchDto; status: CampaignStatus; className?: string }) {
    const reduceMotion = useReducedMotion()
    const motionProps = reduceMotion ? { initial: false as const } : notice
    if (!dispatch.publicada) {
        return (
            <p className={cn("flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {status === "rascunho" || status === "aguardando_aprovacao" ? "O disparo é agendado ao aprovar." : "Sem disparo."}
            </p>
        )
    }
    const p = dispatch.progresso
    const falhas = p ? p.falhas + p.falhasAposEnvio : 0
    return (
        <div className={cn("space-y-2 text-xs", className)} data-testid="dispatch-summary">
            {p ? (
                <>
                    <div className="flex items-baseline justify-between gap-2">
                        <span className="text-muted-foreground">
                            Enviados{" "}
                            <span className="font-mono font-semibold text-foreground tabular-nums">
                                <AnimatedNumber value={p.enviados} />
                            </span>
                            <span className="font-mono tabular-nums"> / <AnimatedNumber value={p.total} /></span>
                        </span>
                        <AnimatedNumber value={pct(p.enviados, p.total)} formatter={(value) => `${Math.round(value)}%`} className="font-mono font-semibold tabular-nums text-foreground" />
                    </div>
                    <DispatchProgressBar total={p.total} enviados={p.enviados} falhas={falhas} className="h-1.5" />
                    <dl className="grid grid-cols-4 gap-2">
                        {(
                            [
                                ["Entregues", p.entregues],
                                ["Lidas", p.lidas],
                                ["Respostas", p.respostas],
                                ["Leads", dispatch.leads],
                            ] as const
                        ).map(([label, value]) => (
                            <div key={label} className="min-w-0">
                                <dt className="truncate text-muted-foreground">{label}</dt>
                                <dd className="font-mono text-sm font-semibold text-foreground tabular-nums">
                                    <AnimatedNumber value={value} />
                                </dd>
                            </div>
                        ))}
                    </dl>
                </>
            ) : (
                <p className="flex items-center gap-1.5 text-muted-foreground">
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    Agendada: o progresso aparece no início do disparo.
                </p>
            )}
            <AnimatePresence initial={false}>
                {(dispatch.pausa || dispatch.limitacao) && (
                    <motion.div key="avisos" {...motionProps} className="flex flex-wrap gap-1.5 overflow-hidden">
                        {dispatch.pausa && (
                            <span className={cn(chip, dispatch.pausa.automatica ? warn : "border-border bg-muted text-muted-foreground")} title={dispatch.pausa.texto}>
                                <PauseCircle className="h-3 w-3 shrink-0" aria-hidden />
                                <span className="line-clamp-1">{dispatch.pausa.texto}</span>
                            </span>
                        )}
                        {dispatch.limitacao && (
                            <span className={cn(chip, warn)} title={dispatch.limitacao.texto}>
                                <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden /> Limitado pela Meta
                            </span>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
