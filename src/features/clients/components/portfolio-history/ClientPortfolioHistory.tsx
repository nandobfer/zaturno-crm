"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowDownRight, ArrowUpRight, Briefcase, Inbox, UserCheck } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { listContainer, listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import type { ClientPortfolioPeriodDto } from "../../types"
import { CLIENT_BOLSAO_LABEL } from "../../utils/client-bolsao"
import { PORTFOLIO_HISTORY_EMPTY } from "../../utils/client-portfolio-history"

const day = (iso: string) => format(new Date(iso), "dd/MM/yyyy", { locale: ptBR })

function PeriodRow({ period }: { period: ClientPortfolioPeriodDto }) {
    const atual = period.ate === null
    const Icon = period.dono ? UserCheck : Inbox
    return (
        <motion.li layout="position" variants={listItem} exit="exit" className="space-y-1.5 rounded-lg border p-3" data-testid="portfolio-period">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className={cn("flex items-center gap-1.5 text-sm font-medium", !period.dono && "text-muted-foreground")}>
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    {period.dono?.nome ?? CLIENT_BOLSAO_LABEL}
                    {atual && <span className="rounded-full bg-primary/10 px-1.5 text-[11px] font-medium text-primary">Atual</span>}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                    {period.desde ? `Desde ${day(period.desde)}` : "Antes do histórico"}
                    {period.ate ? ` · até ${day(period.ate)}` : ""}
                </p>
            </div>
            {(period.entrada || period.saida) && (
                <ul className="space-y-0.5 text-xs">
                    {period.entrada && (
                        <li className="flex items-center gap-1.5">
                            <ArrowDownRight className="h-3 w-3 text-muted-foreground" aria-hidden />
                            <span className="sr-only">Entrada: </span>
                            {period.entrada}
                        </li>
                    )}
                    {period.saida && (
                        <li className="flex items-center gap-1.5 text-muted-foreground">
                            <ArrowUpRight className="h-3 w-3" aria-hidden />
                            <span className="sr-only">Saída: </span>
                            {period.saida}
                        </li>
                    )}
                </ul>
            )}
        </motion.li>
    )
}

/**
 * "Histórico da carteira" (issue #86): um período por dono do cliente (Bolsão quando sem dono), do
 * mais recente ao mais antigo, com desde/até, o evento que o tornou dono e o que encerrou o período.
 * Os dados vêm na ficha do cliente (mesma permissão e escopo).
 */
export function ClientPortfolioHistory({ periods, className }: { periods: ClientPortfolioPeriodDto[]; className?: string }) {
    return (
        <section aria-labelledby="carteira-historico-title" className={cn("space-y-3", className)}>
            <h3 id="carteira-historico-title" className="flex items-center gap-2 text-sm font-semibold">
                <Briefcase className="h-4 w-4 text-primary" aria-hidden /> Histórico da carteira
            </h3>
            {periods.length === 0 ? (
                <EmptyState icon={Briefcase} title={PORTFOLIO_HISTORY_EMPTY} className="py-4" />
            ) : (
                <motion.ul variants={listContainer} initial="hidden" animate="visible" className="space-y-2">
                    <AnimatePresence initial={false}>
                        {periods.map((period) => (
                            <PeriodRow key={period.id} period={period} />
                        ))}
                    </AnimatePresence>
                </motion.ul>
            )}
        </section>
    )
}
