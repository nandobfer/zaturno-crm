"use client"

import { useRef } from "react"
import Link from "next/link"
import { motion, useReducedMotion } from "framer-motion"
import { useVirtualizer } from "@tanstack/react-virtual"
import { BadgePercent } from "lucide-react"
import { cn } from "@/lib/utils"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { formatCustomFieldValue } from "@/features/custom-fields/utils/format"
import { PRODUCTS_PATH } from "../../constants"
import { ALL_UFS } from "../../pricing"
import { formatUnitPrice } from "../../price-label"
import type { ProductDto } from "../../types"
import { ProductOriginTag } from "../ProductOriginTag"
import { ProductThumb } from "../ProductThumb"
import { NextPriceBadge } from "./NextPriceBadge"
import { UfPriceLabel } from "./ProductCard"
import { StockStatusBadge } from "@/features/stock/components/StockStatusBadge"
import { StockUpdatedDot } from "@/features/stock/components/StockUpdatedDot"
import { formatStockQuantity } from "@/features/stock/utils/stock-status"

interface ProductTableProps {
    items: ProductDto[]
    /** Campos personalizados marcados como coluna na lista. */
    fieldColumns: CustomFieldDto[]
    /** UF do preço exibido (`*` = Todas as UFs). */
    uf: string
    /** Com estoque (issue #116): a filial da coluna Disponível. `null` = sem a coluna. */
    stockBranchName?: string | null
}

const ROW_HEIGHT = 64
const VIRTUALIZE_ABOVE = 50
const GRID_BASE = "grid items-center gap-3 px-3"
const TH = "text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"
/** Produto · Categoria · campos marcados como coluna · Preço · [Disponível] · Origem · Situação. */
const gridColumns = (extra: number, stock = false) =>
    ["minmax(0,2.4fr)", "minmax(0,1fr)", ...Array.from({ length: extra }, () => "minmax(0,1fr)"), "minmax(0,1.2fr)", ...(stock ? ["minmax(0,1.2fr)"] : []), "minmax(0,1fr)", "minmax(0,0.7fr)"].join(" ")

function StockColumn({ product }: { product: ProductDto }) {
    const cell = product.estoque
    if (!cell) return <span className="text-xs text-muted-foreground">—</span>
    return (
        <span className="flex min-w-0 flex-col items-start gap-0.5">
            <span className="inline-flex items-center gap-1">
                {cell.disponivel !== null && <span className="font-mono text-sm tabular-nums">{formatStockQuantity(cell.disponivel)}</span>}
                <StockUpdatedDot cell={cell} />
            </span>
            <StockStatusBadge situacao={cell.situacao} desatualizado={cell.desatualizado} />
        </span>
    )
}

function Row({ product, fieldColumns, href, stock }: { product: ProductDto; fieldColumns: CustomFieldDto[]; href: string; stock: boolean }) {
    const byUf = product.precoUf.uf !== ALL_UFS
    const vigente = byUf ? null : product.ofertaVigente
    // `precoUf.valor` distingue sem preço (`null`) de grátis (0); `product.preco` é 0 nos dois casos.
    const preco = vigente?.preco ?? product.precoUf.valor
    return (
        <Link href={href} style={{ gridTemplateColumns: gridColumns(fieldColumns.length, stock) }} className={cn(GRID_BASE, "h-full border-b text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:outline-none", !product.ativo && "opacity-70")}>
            <span className="flex min-w-0 items-center gap-2.5">
                <ProductThumb url={product.imagemUrl} className="h-10 w-10 shrink-0 rounded" iconClassName="h-4 w-4" />
                <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{product.nome}</span>
                    <span className="block truncate font-mono text-[11px] text-muted-foreground">{product.sku}</span>
                </span>
            </span>
            <span className="min-w-0 truncate text-xs">{product.categoria || <span className="text-muted-foreground">—</span>}</span>
            {fieldColumns.map((def) => (
                <span key={def.chave} className="min-w-0 truncate text-xs">
                    {formatCustomFieldValue(def, product.campos[def.chave]) ?? <span className="text-muted-foreground">—</span>}
                </span>
            ))}
            <span className="flex min-w-0 flex-col items-start gap-0.5">
                <span className="flex items-center gap-1 font-mono text-sm tabular-nums">
                    {preco === null ? <span className="font-sans text-xs text-muted-foreground">Sem preço</span> : formatUnitPrice(preco)}
                    {vigente && <BadgePercent className="h-3.5 w-3.5 text-icon-success" aria-label={`Oferta vigente: ${vigente.nome}`} />}
                </span>
                {/* O cabeçalho já diz a UF: na linha, só quando vale o de Todas as UFs. */}
                {!product.precoUf.propria && <UfPriceLabel precoUf={product.precoUf} />}
                <NextPriceBadge proximo={product.precoUf.proximo} />
            </span>
            {stock && <StockColumn product={product} />}
            <span className="min-w-0">
                <ProductOriginTag origem={product.origem} />
            </span>
            <span className={cn("text-xs font-medium", product.ativo ? "text-success" : "text-muted-foreground")}>{product.ativo ? "Ativo" : "Inativo"}</span>
        </Link>
    )
}

/** Visão Lista dos produtos: uma linha por produto; acima de 50, virtualizada (TanStack Virtual). */
export function ProductTable({ items, fieldColumns, uf, stockBranchName = null }: ProductTableProps) {
    const stock = stockBranchName !== null
    const slug = useCompanySlug()
    const scrollRef = useRef<HTMLDivElement>(null)
    const reduceMotion = useReducedMotion()
    const virtualize = items.length > VIRTUALIZE_ABOVE
    const virtualizer = useVirtualizer({ count: virtualize ? items.length : 0, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_HEIGHT, overscan: 8 })
    const href = (product: ProductDto) => `/${slug}${PRODUCTS_PATH}/${product.id}`

    return (
        <div className="overflow-x-auto">
            <div style={{ minWidth: 760 + fieldColumns.length * 140 + (stock ? 140 : 0) }}>
                <div style={{ gridTemplateColumns: gridColumns(fieldColumns.length, stock) }} className={cn(GRID_BASE, "border-b py-3")}>
                    <span className={TH}>Produto</span>
                    <span className={TH}>Categoria</span>
                    {fieldColumns.map((def) => (
                        <span key={def.chave} className={cn(TH, "truncate")} title={def.rotulo}>
                            {def.rotulo}
                        </span>
                    ))}
                    <span className={TH}>{uf === ALL_UFS ? "Preço" : `Preço ${uf}`}</span>
                    {stock && (
                        <span className={cn(TH, "truncate")} title={`Disponível em ${stockBranchName}`}>
                            Disponível
                        </span>
                    )}
                    <span className={TH}>Origem</span>
                    <span className={TH}>Situação</span>
                </div>
                <div ref={scrollRef} className="max-h-[calc(100vh-380px)] min-h-[240px] overflow-y-auto" data-testid="product-table-scroll" aria-label="Produtos">
                    {virtualize ? (
                        <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
                            {virtualizer.getVirtualItems().map((item) => (
                                <div key={items[item.index]!.id} style={{ position: "absolute", top: 0, left: 0, right: 0, height: ROW_HEIGHT, transform: `translateY(${item.start}px)` }}>
                                    <Row product={items[item.index]!} fieldColumns={fieldColumns} href={href(items[item.index]!)} stock={stock} />
                                </div>
                            ))}
                        </div>
                    ) : (
                        items.map((product, index) => (
                            <motion.div key={product.id} initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2, delay: Math.min(index, 10) * 0.02 }} style={{ height: ROW_HEIGHT }}>
                                <Row product={product} fieldColumns={fieldColumns} href={href(product)} stock={stock} />
                            </motion.div>
                        ))
                    )}
                </div>
            </div>
        </div>
    )
}
