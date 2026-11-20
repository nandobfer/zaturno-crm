"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { StatusBadge } from "@/components/crm/status-badge"
import { DURATION } from "@/components/motion/presets"
import { QUOTE_STOCK_FLAGS } from "../constants"
import type { QuoteItemStock } from "../utils/quote-stock"
import { formatStockQuantity } from "../utils/stock-status"
import { StockBalanceLine } from "./StockBalanceLine"
import { StockStatusBadge } from "./StockStatusBadge"

/**
 * Estoque de um item da cotação: "Disponível na filial: {n}" com a situação, "Atualizado em" e, quando falta, o selo
 * Insuficiente ou Sem estoque com as outras filiais que têm o produto. Não bloqueia o envio.
 */
export function QuoteItemStockInfo({ stock }: { stock: QuoteItemStock | null }) {
    const reduce = useReducedMotion()
    if (!stock?.cell) return null
    const { cell, flag, outrasFiliais } = stock
    return (
        <div className="mt-1 space-y-0.5 text-xs" data-testid="quote-item-stock">
            <p className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                <span>Disponível na filial: {cell.disponivel === null ? "—" : formatStockQuantity(cell.disponivel)}</span>
                <StockStatusBadge situacao={cell.situacao} desatualizado={cell.desatualizado} />
                {/* "Sem estoque" já é a situação; o selo extra só para "Insuficiente". */}
                <AnimatePresence initial={false}>
                    {flag === "insuficiente" && (
                        <motion.span key={flag} initial={reduce ? false : { opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={reduce ? undefined : { opacity: 0, scale: 0.9 }} transition={{ duration: DURATION.fast }} className="inline-flex">
                            <StatusBadge tone="danger">{QUOTE_STOCK_FLAGS[flag]}</StatusBadge>
                        </motion.span>
                    )}
                </AnimatePresence>
            </p>
            {/* "Atualizado em" sempre ao lado do saldo (issue #153), com o "+{n} chegando". */}
            <StockBalanceLine cell={cell} />
            {outrasFiliais && <p className="text-[11px] text-muted-foreground">{outrasFiliais}</p>}
        </div>
    )
}
