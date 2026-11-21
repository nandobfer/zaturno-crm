"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { AlertTriangle, Gauge, PauseCircle, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import type { CampaignDispatchDto } from "../../types"

const noticeMotion = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }
const TONE = {
    amber: "border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning text-warning",
    muted: "bg-muted/40 text-foreground",
} as const

interface NoticeProps {
    tone: keyof typeof TONE
    icon: LucideIcon
    title: string
    children?: React.ReactNode
}

function Notice({ tone, icon: Icon, title, children }: NoticeProps) {
    const reduceMotion = useReducedMotion()
    return (
        <motion.div {...(reduceMotion ? { initial: false as const } : noticeMotion)} role="status" className="overflow-hidden">
            <div className={cn("flex items-start gap-3 rounded-md border p-3", TONE[tone])}>
                <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <div className="min-w-0 space-y-0.5 text-sm">
                    <p className="font-medium">{title}</p>
                    {children && <div className="text-xs opacity-90">{children}</div>}
                </div>
            </div>
        </motion.div>
    )
}

interface DispatchNoticesProps {
    dispatch: CampaignDispatchDto
    /** Quem pode retomar vê a orientação da pausa automática. */
    canResume: boolean
}

/** Avisos do motor de disparo no detalhe: pausa (com o motivo da Meta), limitação de ritmo e aviso do número. */
export function DispatchNotices({ dispatch: d, canResume }: DispatchNoticesProps) {
    return (
        <AnimatePresence initial={false}>
            {d.pausa && (
                <Notice key="pausa" tone={d.pausa.automatica ? "amber" : "muted"} icon={PauseCircle} title={d.pausa.automatica ? "Pausada automaticamente" : "Pausada por um usuário"}>
                    {d.pausa.automatica && (
                        <>
                            <p>{d.pausa.texto}</p>
                            {canResume && <p className="mt-1">Resolva o problema e use Retomar. Se ele continuar, a campanha pausa de novo.</p>}
                        </>
                    )}
                </Notice>
            )}
            {d.limitacao && (
                <Notice key="limitacao" tone="amber" icon={Gauge} title="Ritmo limitado pela Meta">
                    {d.limitacao.texto}
                </Notice>
            )}
            {d.aviso && (
                <Notice key="aviso" tone="amber" icon={AlertTriangle} title={d.aviso.texto}>
                    {d.aviso.detalhe}
                </Notice>
            )}
        </AnimatePresence>
    )
}
