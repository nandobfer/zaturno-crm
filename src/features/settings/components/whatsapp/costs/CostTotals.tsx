"use client"

import { AnimatePresence, motion } from "framer-motion"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { guideTarget } from "@/features/guides/catalog/targets"
import { formatBrl } from "@/features/whatsapp/costs/constants"
import type { RealCostDto, WhatsAppCostsDto } from "@/features/whatsapp/costs/types"
import { RealCostBlock } from "./RealCostBlock"

interface CostTotalsProps {
    estimado: WhatsAppCostsDto["estimado"]
    real: { data: RealCostDto | undefined; loading: boolean; error: boolean; fetching: boolean; onRetry: () => void }
}

const count = (value: number) => value.toLocaleString("pt-BR")

/**
 * Quadro de totais (ZC-45, D6): custo estimado e "Custo real na Meta" SEMPRE lado a lado (2 colunas também no celular),
 * em qualquer situação — sem custo real, o bloco mostra o motivo no lugar do valor, sem esconder o estimado.
 */
export function CostTotals({ estimado, real }: CostTotalsProps) {
    return (
        <div className="space-y-2" {...guideTarget("whatsapp.custos.totais")}>
            <div className="grid grid-cols-2 gap-3">
                <div className="flex h-full flex-col gap-1 rounded-lg border bg-muted/30 p-4" data-testid="estimated-cost-block">
                    <p className="text-xs text-muted-foreground">Custo estimado</p>
                    <p className="break-words text-lg font-semibold tabular-nums">
                        <AnimatedNumber value={estimado.custo} formatter={formatBrl} duration={0.3} />
                    </p>
                    <p className="text-xs text-muted-foreground">
                        {count(estimado.cobraveis)} mensage{estimado.cobraveis === 1 ? "m cobrável" : "ns cobráveis"} · {count(estimado.gratuitas)} gratuita{estimado.gratuitas === 1 ? "" : "s"}
                        {estimado.aConfirmar > 0 && ` · ${count(estimado.aConfirmar)} a confirmar`}
                    </p>
                </div>
                <RealCostBlock {...real} />
            </div>
            <AnimatePresence initial={false}>
                {estimado.semPreco > 0 && (
                    <motion.p key="parcial" role="note" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-xs font-medium text-warning">
                        Totais parciais: {count(estimado.semPreco)} mensage{estimado.semPreco === 1 ? "m" : "ns"} sem preço definido
                    </motion.p>
                )}
            </AnimatePresence>
        </div>
    )
}
