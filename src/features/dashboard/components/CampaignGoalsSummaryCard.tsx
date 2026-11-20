"use client"

import { motion, useReducedMotion } from "framer-motion"
import { ArrowRight, Target } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { fadeUp } from "@/components/motion/presets"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { CampaignGoalsSummaryDto } from "../types"
import { formatValue } from "../utils/format"

/**
 * "Metas das campanhas" (aba Resultados): quantas campanhas do período atingiram a meta financeira
 * e o total realizado × o total das metas; "Ver campanhas" abre a aba Campanhas.
 */
export function CampaignGoalsSummaryCard({ summary, onSeeCampaigns, className }: { summary: CampaignGoalsSummaryDto | null; onSeeCampaigns?: () => void; className?: string }) {
    const reduceMotion = useReducedMotion()
    const progress = summary && summary.meta > 0 ? summary.realizado / summary.meta : null
    return (
        <motion.div variants={fadeUp} initial="hidden" animate="visible" data-indicator="Metas das campanhas" className={cn("flex flex-col rounded-lg border bg-card p-3 shadow-sm", className)}>
            <div className="mb-1.5 flex items-center justify-between gap-1">
                <span className="text-xs font-medium text-muted-foreground">Metas das campanhas</span>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-primary/10 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:text-primary">
                    <Target aria-hidden />
                </span>
            </div>
            {!summary ? (
                <p className="flex-1 text-sm text-muted-foreground">Nenhuma campanha com meta no período.</p>
            ) : (
                <div className="flex-1 space-y-1.5">
                    <p className="text-sm" data-testid="goals-summary-count">
                        <AnimatedNumber value={summary.atingiram} className="font-mono text-xl font-semibold tabular-nums" /> de {summary.total} {summary.total === 1 ? "campanha atingiu" : "campanhas atingiram"} a meta financeira
                    </p>
                    <div role="progressbar" aria-label="Realizado das metas financeiras" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, (progress ?? 0) * 100))} className="h-2 overflow-hidden rounded-full bg-muted">
                        <motion.div className={cn("h-full rounded-full", progress !== null && progress >= 1 ? "bg-emerald-500" : "bg-primary")} initial={false} animate={{ width: `${Math.min(100, (progress ?? 0) * 100)}%` }} transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }} />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                        {formatValue(summary.realizado, "brl")} de {formatValue(summary.meta, "brl")}
                        {progress !== null && <> · {formatValue(Math.round(progress * 1000) / 10, "percent")} atingido</>}
                    </p>
                </div>
            )}
            {onSeeCampaigns && (
                <Button type="button" variant="link" size="sm" className="mt-1 h-auto self-start p-0 text-xs" onClick={onSeeCampaigns}>
                    Ver campanhas <ArrowRight className="ml-1 h-3 w-3" aria-hidden />
                </Button>
            )}
        </motion.div>
    )
}
