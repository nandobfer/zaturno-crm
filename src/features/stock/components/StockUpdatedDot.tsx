"use client"

import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/utils"
import type { StockCell } from "../types"
import { formatInTransit, formatStockUpdated } from "../utils/stock-status"

const NO_INFO = "A fonte não trouxe o produto nesta filial"

/** Texto de quando o saldo foi atualizado (e o "+{n} chegando"), o mesmo do `StockBalanceLine`. */
export function stockUpdatedText(cell: Pick<StockCell, "atualizadoEm" | "emTransito" | "previsaoChegada">): string {
    if (!cell.atualizadoEm) return NO_INFO
    const transit = formatInTransit(cell.emTransito, cell.previsaoChegada)
    return [formatStockUpdated(cell.atualizadoEm), transit].filter(Boolean).join(" · ")
}

/**
 * "Atualizado em" ao lado do saldo nas colunas estreitas (tela Estoque e lista de produtos, issue #153):
 * bolinha verde (atualizado nas últimas 24 h) ou âmbar (Desatualizado) com o texto completo no tooltip.
 * Fica dentro de linhas que são links: o gatilho é um `span` (nada focável dentro do link) e o texto vai
 * também em `sr-only`, que entra no nome da linha. Sem data (Sem informação), só o texto `sr-only`.
 */
export function StockUpdatedDot({ cell, className }: { cell: Pick<StockCell, "atualizadoEm" | "emTransito" | "previsaoChegada" | "desatualizado">; className?: string }) {
    const text = stockUpdatedText(cell)
    if (!cell.atualizadoEm) return <span className="sr-only">{text}</span>
    return (
        <Tooltip content={text} delay={150}>
            <span className={cn("inline-flex h-4 w-4 shrink-0 items-center justify-center", className)} data-testid="stock-updated-dot" data-stale={cell.desatualizado ? "true" : "false"}>
                <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", cell.desatualizado ? "bg-warning-bold" : "bg-success-bold")} />
                <span className="sr-only">{text}</span>
            </span>
        </Tooltip>
    )
}
