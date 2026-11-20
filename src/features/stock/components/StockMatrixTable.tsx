"use client"

import { useRef } from "react"
import Link from "next/link"
import { motion, useReducedMotion } from "framer-motion"
import { useVirtualizer } from "@tanstack/react-virtual"
import { cn } from "@/lib/utils"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { PRODUCTS_PATH } from "@/features/products/constants"
import type { ProductStockRow, StockBranchRef, StockCell } from "../types"
import { formatStockQuantity } from "../utils/stock-status"
import { StockUpdatedDot } from "./StockUpdatedDot"
import { StockStatusBadge } from "./StockStatusBadge"

const ROW_HEIGHT = 64
const VIRTUALIZE_ABOVE = 50
const PRODUCT_COLUMN = 260
const BRANCH_COLUMN = 150
const TH = "text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"

const gridColumns = (branches: number) => [`${PRODUCT_COLUMN}px`, ...Array.from({ length: branches }, () => `minmax(${BRANCH_COLUMN}px,1fr)`)].join(" ")

export function StockMatrixCell({ cell }: { cell: StockCell }) {
    return (
        <span className="flex min-w-0 flex-col items-start gap-0.5">
            <span className="inline-flex items-center gap-1">
                <span className="font-mono text-sm tabular-nums">{cell.disponivel === null ? <span className="font-sans text-xs text-muted-foreground">—</span> : formatStockQuantity(cell.disponivel)}</span>
                <StockUpdatedDot cell={cell} />
            </span>
            <StockStatusBadge situacao={cell.situacao} desatualizado={cell.desatualizado} />
        </span>
    )
}

function Row({ row, href, columns }: { row: ProductStockRow; href: string; columns: string }) {
    return (
        <Link href={href} style={{ gridTemplateColumns: columns }} className="grid h-full items-center gap-3 border-b px-3 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:outline-none">
            <span className="sticky left-0 z-[1] min-w-0 bg-card">
                <span className="block truncate text-sm font-medium">{row.nome}</span>
                <span className="block truncate font-mono text-[11px] text-muted-foreground">
                    {row.sku}
                    {row.categoria ? ` · ${row.categoria}` : ""}
                </span>
            </span>
            {row.saldos.map((cell) => (
                <StockMatrixCell key={cell.filialId} cell={cell} />
            ))}
        </Link>
    )
}

/**
 * Tela Estoque: uma linha por produto e as filiais lado a lado (disponível e situação). A coluna do
 * produto fica fixa ao rolar para os lados; acima de 50 produtos, virtualizada. Clicar abre a aba
 * Estoque da ficha.
 */
export function StockMatrixTable({ items, filiais }: { items: ProductStockRow[]; filiais: StockBranchRef[] }) {
    const slug = useCompanySlug()
    const scrollRef = useRef<HTMLDivElement>(null)
    const reduceMotion = useReducedMotion()
    const virtualize = items.length > VIRTUALIZE_ABOVE
    const virtualizer = useVirtualizer({ count: virtualize ? items.length : 0, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_HEIGHT, overscan: 8 })
    const columns = gridColumns(filiais.length)
    const href = (row: ProductStockRow) => `/${slug}${PRODUCTS_PATH}/${row.productId}?aba=estoque`

    return (
        <div ref={scrollRef} className="max-h-[calc(100vh-340px)] min-h-[240px] overflow-auto" aria-label="Estoque por filial" data-testid="stock-matrix-scroll">
            <div style={{ minWidth: PRODUCT_COLUMN + filiais.length * BRANCH_COLUMN }}>
                <div style={{ gridTemplateColumns: columns }} className="sticky top-0 z-[2] grid items-center gap-3 border-b bg-card px-3 py-3">
                    <span className={cn(TH, "sticky left-0 bg-card")}>Produto</span>
                    {filiais.map((filial) => (
                        <span key={filial.id} className={cn(TH, "truncate")} title={`${filial.nome} (${filial.codigo})`}>
                            {filial.nome}
                        </span>
                    ))}
                </div>
                {virtualize ? (
                    <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
                        {virtualizer.getVirtualItems().map((item) => (
                            <div key={items[item.index]!.productId} style={{ position: "absolute", top: 0, left: 0, right: 0, height: ROW_HEIGHT, transform: `translateY(${item.start}px)` }}>
                                <Row row={items[item.index]!} href={href(items[item.index]!)} columns={columns} />
                            </div>
                        ))}
                    </div>
                ) : (
                    items.map((row, index) => (
                        <motion.div key={row.productId} initial={reduceMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, delay: Math.min(index, 10) * 0.02 }} style={{ height: ROW_HEIGHT }}>
                            <Row row={row} href={href(row)} columns={columns} />
                        </motion.div>
                    ))
                )}
            </div>
        </div>
    )
}
