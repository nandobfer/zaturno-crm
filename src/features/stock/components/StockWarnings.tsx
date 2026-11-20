"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { AlertTriangle } from "lucide-react"
import { DURATION } from "@/components/motion/presets"
import type { BranchStockView } from "../hooks/useBranchStock"

/**
 * Avisos de estoque dos produtos escolhidos nas filiais da oferta ou da campanha: "{produto} está sem
 * estoque em {n} das filiais escolhidas." Não bloqueia nada.
 */
export function StockWarnings({ productIds, stock }: { productIds: readonly string[]; stock: Pick<BranchStockView, "enabled" | "warning"> }) {
    const reduce = useReducedMotion()
    if (!stock.enabled) return null
    const messages = productIds.map((id) => ({ id, mensagem: stock.warning(id)?.mensagem })).filter((item): item is { id: string; mensagem: string } => Boolean(item.mensagem))
    return (
        <AnimatePresence initial={false}>
            {messages.length > 0 && (
                <motion.ul
                    key="stock-warnings"
                    initial={reduce ? false : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={reduce ? undefined : { opacity: 0, height: 0 }}
                    transition={{ duration: DURATION.base }}
                    role="status"
                    aria-label="Avisos de estoque"
                    className="space-y-1 overflow-hidden rounded-md bg-warning px-3 py-2 text-xs text-warning"
                >
                    {messages.map((item) => (
                        <li key={item.id} className="flex items-start gap-1.5">
                            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                            {item.mensagem}
                        </li>
                    ))}
                </motion.ul>
            )}
        </AnimatePresence>
    )
}
