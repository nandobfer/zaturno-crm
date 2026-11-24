"use client"

import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { BadgePercent } from "lucide-react"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { PriceTag } from "@/features/offers/components/shared/PriceTag"
import type { ProductDto } from "../../types"

interface ProductSummaryCardProps {
    nome: string
    sku: string
    /** `null` = sem preço (campo vazio). */
    preco: number | null
    unidade: string
    product: ProductDto | null
    image: React.ReactNode
}

/** Painel lateral do produto: imagem, nome, preço ao vivo e a oferta vigente (se houver). */
export function ProductSummaryCard({ nome, sku, preco, unidade, product, image }: ProductSummaryCardProps) {
    const slug = useCompanySlug()
    const vigente = product?.ofertaVigente ?? null
    return (
        <section className="space-y-4 rounded-md border bg-card p-6 shadow-sm">
            {image}
            <div className="space-y-1">
                <p className="truncate text-base font-semibold">{nome || "Novo produto"}</p>
                {sku && <p className="font-mono text-xs text-muted-foreground">{sku}</p>}
                {typeof preco === "number" && Number.isFinite(preco) && <PriceTag preco={preco} unidade={unidade} size="md" className="justify-start" />}
            </div>
            <AnimatePresence initial={false}>
                {vigente && (
                    <motion.div key={vigente.id} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                        <Link
                            href={`/${slug}/ofertas/${vigente.id}`}
                            className="flex items-start gap-2 rounded-md bg-success p-3 text-sm text-success transition-opacity hover:opacity-90"
                        >
                            <BadgePercent className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                            <span className="min-w-0">
                                <span className="block truncate font-medium">{vigente.nome}</span>
                                <span className="text-xs">Em oferta agora por </span>
                                <PriceTag preco={vigente.preco} precoCheio={product?.preco} className="inline-flex justify-start" />
                            </span>
                        </Link>
                    </motion.div>
                )}
            </AnimatePresence>
        </section>
    )
}
