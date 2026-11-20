"use client"

import { AlarmClock, MapPinOff, Pickaxe, RefreshCw, TriangleAlert, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { PORTFOLIO_BADGE, ReturnBadge } from "@/features/portfolios/components/badges/PortfolioBadges"
import type { WhoToServeReasonType } from "../constants"
import type { WhoToServeReason } from "../types"
import { reasonLabel } from "../utils/who-to-serve-reasons"

const STYLE: Record<Exclude<WhoToServeReasonType, "volta_ao_bolsao">, { icon: LucideIcon; className: string }> = {
    tarefa_atrasada: { icon: AlarmClock, className: "border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400" },
    visita_vencida: { icon: MapPinOff, className: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300" },
    em_risco: { icon: TriangleAlert, className: "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900/50 dark:bg-orange-950/30 dark:text-orange-400" },
    momento_recompra: { icon: RefreshCw, className: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400" },
    indicado_garimpeiro: { icon: Pickaxe, className: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900/50 dark:bg-violet-950/30 dark:text-violet-400" },
}

/** Motivos do "Quem atender hoje" (issue #90), no estilo dos selos da carteira. */
export function ReasonBadges({ motivos }: { motivos: readonly WhoToServeReason[] }) {
    return (
        <span className="flex min-w-0 flex-wrap items-center gap-1" aria-label={`Motivos: ${motivos.map(reasonLabel).join(", ")}`}>
            {motivos.map((reason) => {
                if (reason.tipo === "volta_ao_bolsao") return <ReturnBadge key={reason.tipo} dias={reason.dias ?? 0} />
                const { icon: Icon, className } = STYLE[reason.tipo]
                const label = reasonLabel(reason)
                return (
                    <span key={reason.tipo} className={cn(PORTFOLIO_BADGE, className)} title={label}>
                        <Icon className="h-3 w-3 shrink-0" aria-hidden />
                        <span className="truncate">{label}</span>
                    </span>
                )
            })}
        </span>
    )
}
