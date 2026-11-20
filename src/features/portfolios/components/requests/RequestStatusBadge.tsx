"use client"

import { cn } from "@/lib/utils"
import type { PortfolioRequestStatus } from "../../constants"

const TONE: Record<PortfolioRequestStatus, string> = {
    aguardando: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-400",
    aprovado: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400",
    atendido: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400",
    recusado: "border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400",
}

/** Status do pedido de carteira: "Aguardando aprovação", "Aprovado", "Atendido", "Recusado". */
export function RequestStatusBadge({ status, label }: { status: PortfolioRequestStatus; label: string }) {
    return <span className={cn("inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold", TONE[status])}>{label}</span>
}
