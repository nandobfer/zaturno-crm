"use client"

import { AnimatePresence, motion } from "framer-motion"
import type { AiCostTotalsDto } from "../../costs"

/**
 * Avisos do custo (ZC-63): totais parciais com os modelos sem preço, valores estimados (histórico sem a separação do
 * cache) e os avisos do custo efetivo (PTAX ausente, dia da assinatura não lido, créditos vencidos ou esgotados).
 */
export function CostNotes({ cost }: { cost: AiCostTotalsDto | null | undefined }) {
    const items: { key: string; text: string }[] = []
    if (cost?.partial) items.push({ key: "partial", text: cost.missingPrices.length ? `Totais parciais (*): sem preço para ${cost.missingPrices.join(", ")}. Custo desconhecido não é considerado zero.` : "Totais parciais (*): há chamadas sem custo efetivo conhecido. Custo desconhecido não é considerado zero." })
    if (cost?.estimated) items.push({ key: "estimated", text: "Valores com ~ são estimados: registros anteriores à medição do custo, calculados pelo preço atual e pelos tokens de entrada e saída, sem a separação do cache." })
    if (cost?.brlPartial) items.push({ key: "brl", text: "Parte dos valores em R$ ficou indisponível por falta da cotação PTAX do dia." })
    for (const notice of cost?.notices ?? []) items.push({ key: notice, text: notice })
    return (
        <div className="space-y-1" data-slot="cost-notes">
            <AnimatePresence initial={false}>
                {items.map((item) => (
                    <motion.p key={item.key} role="note" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="text-xs text-muted-foreground">
                        {item.text}
                    </motion.p>
                ))}
            </AnimatePresence>
        </div>
    )
}
