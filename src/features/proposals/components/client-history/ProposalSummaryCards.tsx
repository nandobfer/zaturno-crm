"use client"

import { AnimatePresence, motion } from "framer-motion"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { fadeUp } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { approvedAmount, cancelledCaption, type HistorySummary } from "../../utils/client-history"

/**
 * Resumo do histórico (cliente inteiro; os filtros não mudam): Vigentes, Aprovadas, Reprovadas,
 * Aguardando cliente e, com a configuração ligada, Canceladas. 4 ou 5 colunas no computador, 2 no
 * tablet e 1 no celular.
 */
export function ProposalSummaryCards({ summary }: { summary: HistorySummary }) {
    const cards = [
        { label: "Vigentes", value: summary.vigentes, caption: "Versão mais recente de cada documento" },
        { label: "Aprovadas", value: summary.aprovadas, caption: summary.valorAprovado > 0 ? `${approvedAmount(summary.valorAprovado)} aprovados` : null },
        { label: "Reprovadas", value: summary.reprovadas, caption: null },
        { label: "Aguardando cliente", value: summary.aguardando, caption: "Sem aprovação nem reprovação" },
    ]
    const cancelled = summary.canceladas
    return (
        <div className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2", cancelled ? "lg:grid-cols-5" : "lg:grid-cols-4")}>
            {cards.map((card) => (
                <div key={card.label} className="rounded-xl border p-4" data-testid={`summary-${card.label}`}>
                    <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
                    <AnimatedNumber value={card.value} className="text-2xl font-semibold" />
                    {card.caption && <p className="text-xs text-muted-foreground">{card.caption}</p>}
                </div>
            ))}
            <AnimatePresence initial={false}>
                {cancelled && (
                    <motion.div key="canceladas" variants={fadeUp} initial="hidden" animate="visible" exit="exit" className="rounded-xl border border-dashed p-4" data-testid="summary-Canceladas">
                        <p className="text-xs font-medium text-muted-foreground">Canceladas</p>
                        <AnimatedNumber value={cancelled.cotacoes + cancelled.propostas} className="text-2xl font-semibold" />
                        <p className="text-xs text-muted-foreground">{cancelledCaption(cancelled)}</p>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
