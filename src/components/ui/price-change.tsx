import { ArrowRight } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { StatusBadge } from "@/components/crm/status-badge"
import { cn } from "@/lib/utils"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

interface PriceChangeProps {
    before: number
    after: number
    /** Por que o valor mudou (ex.: "Oferta encerrada"). */
    reason?: string
    className?: string
}

/** Antes → depois de um valor monetário, com o novo valor animado e o motivo num selo. */
export function PriceChange({ before, after, reason, className }: PriceChangeProps) {
    const up = after > before
    return (
        <span className={cn("inline-flex flex-wrap items-center gap-1.5 text-sm", className)} aria-label={`${brl(before)} para ${brl(after)}${reason ? `, ${reason}` : ""}`}>
            <span className="text-muted-foreground line-through">{brl(before)}</span>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            <AnimatedNumber value={after} formatter={brl} className={cn("font-semibold tabular-nums", up ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300")} />
            {reason && <StatusBadge tone={up ? "warning" : "success"}>{reason}</StatusBadge>}
        </span>
    )
}
