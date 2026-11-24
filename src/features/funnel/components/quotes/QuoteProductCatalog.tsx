"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Check, Plus, SearchX } from "lucide-react"
import { Button } from "@/components/ui/button"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Search } from "@/components/zaturno/search"
import { Skeleton } from "@/components/ui/skeleton"
import { StatusBadge } from "@/components/crm/status-badge"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listContainer, listItem } from "@/components/motion/presets"
import { ProductThumb } from "@/features/products/components/ProductThumb"
import { formatUnitPrice } from "@/features/products/price-label"
import type { QuoteCatalogQuery } from "../../schemas"
import type { QuoteCatalogItemDto } from "../../types"
import { useDebouncedValue, useQuoteCatalog } from "../../hooks/useQuotes"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

const OFFER_FILTER = [
    { value: "todos", label: "Todos" },
    { value: "com", label: "Com oferta" },
    { value: "sem", label: "Sem oferta" },
] as const

interface QuoteProductCatalogProps {
    leadId: string
    open: boolean
    /** Filial da venda do catálogo (preços da UF dela); `undefined` = a padrão. */
    filialVendaId?: string
    selected: ReadonlySet<string>
    onAdd: (product: QuoteCatalogItemDto) => void
    /** Cotação com o máximo de itens (MSG-057): não adiciona mais. */
    full?: boolean
}

/** Linhas do catálogo têm altura fixa: a lista mostra 5 por vez e rola o resto. */
export const CATALOG_ROW_CLASS = "h-14"
export const CATALOG_LIST_CLASS = "max-h-[calc(17.5rem+6px)]"

/**
 * Busca em TODO o catálogo ativo (RF-002): por nome ou código, com filtro de oferta. Cada produto
 * mostra foto, preço de entrada (oferta da filial do cliente ou tabela) e a oferta aplicada, com
 * o preço de tabela riscado. Vários produtos entram sem fechar a busca (RF-033).
 */
export function QuoteProductCatalog({ leadId, open, filialVendaId, selected, onAdd, full = false }: QuoteProductCatalogProps) {
    const [busca, setBusca] = useState("")
    const [oferta, setOferta] = useState<QuoteCatalogQuery["oferta"]>("todos")
    const debounced = useDebouncedValue(busca)
    const catalog = useQuoteCatalog(leadId, { busca: debounced, oferta, filialVendaId }, open)
    const products = catalog.data?.produtos ?? []

    return (
        <section aria-label="Catálogo de produtos" className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
                <Search label="Buscar produto" value={busca} onValueChange={setBusca} placeholder="Buscar produto por nome ou código" className="min-w-0 flex-1 basis-56" />
                <OptionTabs
                    options={OFFER_FILTER}
                    value={oferta}
                    onChange={setOferta}
                    aria-label="Filtrar por oferta"
                    className="h-9 w-full shrink-0 items-center py-0.5 sm:w-auto [&>button]:whitespace-nowrap [&>button]:py-1"
                />
            </div>
            <div className={`${CATALOG_LIST_CLASS} overflow-y-auto rounded-lg border`} data-testid="quote-catalog-list">
                {catalog.isLoading ? (
                    <div className="space-y-2 p-2" aria-busy="true">
                        {[0, 1, 2].map((index) => (
                            <Skeleton key={index} className="h-12 w-full" />
                        ))}
                    </div>
                ) : catalog.isError ? (
                    <ErrorState title="Não foi possível carregar os produtos." onRetry={() => void catalog.refetch()} />
                ) : products.length === 0 ? (
                    <EmptyState
                        icon={SearchX}
                        className="py-8"
                        title={debounced ? `Nenhum produto encontrado para "${debounced}".` : "Nenhum produto ativo neste filtro."}
                        actionLabel={debounced ? "Limpar busca" : undefined}
                        onAction={debounced ? () => setBusca("") : undefined}
                    />
                ) : (
                    <motion.ul variants={listContainer} initial="hidden" animate="visible" className="divide-y">
                        <AnimatePresence initial={false}>
                            {products.map((product) => (
                                <CatalogRow key={product.productId} product={product} added={selected.has(product.productId)} disabled={full} onAdd={onAdd} />
                            ))}
                        </AnimatePresence>
                    </motion.ul>
                )}
            </div>
        </section>
    )
}

function CatalogRow({ product, added, disabled, onAdd }: { product: QuoteCatalogItemDto; added: boolean; disabled: boolean; onAdd: (product: QuoteCatalogItemDto) => void }) {
    const name = `${product.sku} · ${product.nome}`
    return (
        <motion.li variants={listItem} exit="exit" className={`flex ${CATALOG_ROW_CLASS} items-center gap-3 px-3 text-sm`}>
            <ProductThumb url={product.imagemUrl} className="h-10 w-10" />
            <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{product.nome}</p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span>{product.sku}</span>
                    {product.oferta && <StatusBadge tone="brand">{product.oferta.nome}</StatusBadge>}
                </p>
            </div>
            <div className="text-right">
                {product.oferta && <p className="text-[11px] text-muted-foreground line-through">{brl(product.precoTabela)}</p>}
                <p className="font-mono text-sm font-semibold">{formatUnitPrice(product.preco)}</p>
            </div>
            <Button type="button" size="sm" variant={added ? "ghost" : "outline"} disabled={added || disabled} onClick={() => onAdd(product)} aria-label={added ? `${name} já está na cotação` : `Adicionar ${name}`}>
                {added ? <Check className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
                <span className="ml-1 hidden sm:inline">{added ? "Na cotação" : "Adicionar"}</span>
            </Button>
        </motion.li>
    )
}
