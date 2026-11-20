"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { BadgePercent, Tag } from "lucide-react"
import { cn } from "@/lib/utils"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { PriceTag } from "@/features/offers/components/shared/PriceTag"
import { PRODUCTS_PATH } from "../../constants"
import type { ProductDto } from "../../types"
import { ProductThumb } from "../ProductThumb"
import { ProductOriginTag } from "../ProductOriginTag"
import { ALL_UFS } from "../../pricing"
import { NextPriceBadge } from "./NextPriceBadge"
import { StockStatusBadge } from "@/features/stock/components/StockStatusBadge"
import { StockUpdatedDot } from "@/features/stock/components/StockUpdatedDot"
import { formatStockQuantity } from "@/features/stock/utils/stock-status"

/** Preço do card: na UF escolhida (sem preço próprio, o de Todas as UFs) ou o base com a oferta vigente. */
export function UfPriceLabel({ precoUf }: { precoUf: ProductDto["precoUf"] }) {
    if (precoUf.uf === ALL_UFS) return null
    return <span className="text-[10px] text-muted-foreground">{precoUf.propria ? `Preço ${precoUf.uf}` : `${precoUf.uf} · vale Todas as UFs`}</span>
}

/** Card do produto: imagem, SKU, preço (da UF escolhida) e o selo da oferta vigente (preço cheio riscado). */
export function ProductCard({ product }: { product: ProductDto }) {
    const slug = useCompanySlug()
    const vigente = product.ofertaVigente
    // ponytail: a oferta ainda é calculada sobre o preço de Todas as UFs; por UF entra na fase 7.
    const byUf = product.precoUf.uf !== ALL_UFS
    return (
        <motion.article
            whileHover={{ y: -2 }}
            transition={{ duration: 0.15 }}
            className={cn("rounded-md border bg-card shadow-sm transition-shadow hover:shadow-md", !product.ativo && "opacity-70")}
            aria-label={product.nome}
        >
            <Link href={`/${slug}${PRODUCTS_PATH}/${product.id}`} className="flex gap-3 p-3">
                <ProductThumb url={product.imagemUrl} className="h-20 w-20 rounded-md" iconClassName="h-7 w-7" />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] text-muted-foreground">{product.sku}</span>
                        {!product.ativo && <span className="rounded border bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">Inativo</span>}
                        <ProductOriginTag origem={product.origem} />
                        {product.categoria && (
                            <span className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                <Tag className="h-2.5 w-2.5" aria-hidden />
                                {product.categoria}
                            </span>
                        )}
                    </span>
                    <span className="truncate text-sm font-semibold leading-tight">{product.nome}</span>
                    <NextPriceBadge proximo={product.precoUf.proximo} />
                    {product.estoque && (
                        <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                            {product.estoque.disponivel !== null && <span>Disponível: {formatStockQuantity(product.estoque.disponivel)}</span>}
                            <StockUpdatedDot cell={product.estoque} />
                            <StockStatusBadge situacao={product.estoque.situacao} desatualizado={product.estoque.desatualizado} />
                        </span>
                    )}
                    <span className="mt-auto flex flex-wrap items-end justify-between gap-2">
                        {vigente ? (
                            <span
                                className="inline-flex min-w-0 items-center gap-1 rounded bg-success px-1.5 py-0.5 text-[11px] font-medium text-success"
                                title={`Oferta vigente: ${vigente.nome}`}
                            >
                                <BadgePercent className="h-3 w-3 shrink-0" aria-hidden />
                                <span className="truncate">{vigente.nome}</span>
                            </span>
                        ) : (
                            <span className="text-[11px] text-muted-foreground">{product.ofertas > 0 ? `${product.ofertas} ${product.ofertas === 1 ? "oferta" : "ofertas"}` : "Sem oferta"}</span>
                        )}
                        <span className="flex flex-col items-end">
                            {byUf && product.precoUf.valor === null ? (
                                <span className="text-xs text-muted-foreground">Sem preço</span>
                            ) : (
                                <PriceTag preco={byUf ? product.precoUf.valor! : (vigente?.preco ?? product.preco)} precoCheio={!byUf && vigente ? product.preco : undefined} unidade={product.unidade} />
                            )}
                            <UfPriceLabel precoUf={product.precoUf} />
                        </span>
                    </span>
                </span>
            </Link>
        </motion.article>
    )
}
