"use client"

import { useDeferredValue, useMemo, useState } from "react"
import { useFormContext, useWatch } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, CheckCircle2, Package, RotateCw, X } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Search as SearchField } from "@/components/zaturno/search"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { ProductOptionRow } from "@/features/offers/components/form/ProductPicker"
import { cn } from "@/lib/utils"
import { isSellablePrice } from "@/features/products/price-rules"
import { formatUnitPrice } from "@/features/products/price-label"
import { ToggleChip, toggleIn } from "../ToggleChip"
import type { CampaignData, CampaignInput } from "../../../schemas"
import { StockStatusBadge } from "@/features/stock/components/StockStatusBadge"
import { StockWarnings } from "@/features/stock/components/StockWarnings"
import { useProductsPickerData } from "../../../hooks/useProductsPickerData"

interface ProductsPickerProps {
    value: string[]
    onChange: (productIds: string[]) => void
    readOnly: boolean
}

/** Itens visíveis de uma vez (refine a busca para ver os demais). */
const VISIBLE = 50

/**
 * Produtos avulsos (fora de uma oferta), a preço cheio: busca por nome ou código e filtro por categoria;
 * só produtos ativos com preço (R$ 0,00 = grátis, ZC-35; #54). Os escolhidos ficam no topo e saem com um
 * clique; escolhido que ficou sem preço aparece marcado e sai ao salvar. Com estoque (issue #116): selo e
 * aviso dos produtos sem estoque ou com estoque baixo nas filiais do segmento e o filtro "Com estoque",
 * calculados no servidor sobre o catálogo inteiro (issue #153).
 */
export function ProductsPicker({ value, onChange, readOnly }: ProductsPickerProps) {
    const { control } = useFormContext<CampaignInput, unknown, CampaignData>()
    const segmento = useWatch({ control, name: "segmento.filiais" })
    const filialIds = useMemo(() => (segmento === "todas" || !segmento ? null : segmento), [segmento])
    const [busca, setBusca] = useState("")
    const [categorias, setCategorias] = useState<string[]>([])
    const [comEstoque, setComEstoque] = useState(false)
    const deferred = useDeferredValue(busca.trim())
    const { list, sellable, chosenItems, stock } = useProductsPickerData({ value, filialIds, busca: deferred, categorias, comEstoque })
    const selected = new Set(value)
    const items = sellable.slice(0, VISIBLE)
    const hidden = sellable.length - items.length

    return (
        <div className="space-y-4">
            <div className="space-y-1.5">
                <p className="text-sm font-medium">
                    Produtos escolhidos <span className="font-normal text-muted-foreground">· {value.length.toLocaleString("pt-BR")}</span>
                </p>
                {value.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nenhum produto escolhido. Os produtos entram pelo preço cheio.</p>
                ) : (
                    <ul className="flex flex-wrap gap-1.5" aria-label="Produtos escolhidos">
                        <AnimatePresence initial={false}>
                            {chosenItems.map((product) => {
                                const preco = product.precoUf.valor
                                return (
                                <motion.li
                                    key={product.id}
                                    initial={{ opacity: 0, scale: 0.85 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.85 }}
                                    transition={{ duration: 0.15 }}
                                    className={cn(
                                        "inline-flex max-w-full items-center gap-1.5 rounded-full border py-0.5 pl-2.5 pr-1 text-xs font-medium",
                                        isSellablePrice(preco) ? "border-primary/25 bg-primary/10 text-primary" : "border-destructive/30 bg-destructive/10 text-destructive",
                                    )}
                                    title={isSellablePrice(preco) ? undefined : "Sem preço: sai da campanha ao salvar"}
                                >
                                    <span className="truncate">{product.nome}</span>
                                    <span className="font-mono tabular-nums">{isSellablePrice(preco) ? formatUnitPrice(preco) : "sem preço"}</span>
                                    {stock.warning(product.id) && <StockStatusBadge situacao={stock.warning(product.id)!.selo} />}
                                    {!readOnly && (
                                        <button type="button" onClick={() => onChange(value.filter((id) => id !== product.id))} className="rounded-full p-0.5 hover:bg-primary/20" aria-label={`Remover ${product.nome}`}>
                                            <X className="h-3 w-3" aria-hidden />
                                        </button>
                                    )}
                                </motion.li>
                                )
                            })}
                        </AnimatePresence>
                    </ul>
                )}
                <StockWarnings productIds={value} stock={stock} />
                <AnimatePresence initial={false}>
                    {stock.error && (
                        <motion.div
                            key="stock-error"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.2 }}
                            role="alert"
                            className="flex items-center justify-between gap-3 overflow-hidden rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                        >
                            <span className="flex items-center gap-1.5">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                Não foi possível carregar o estoque.
                            </span>
                            <Button size="sm" iconBefore={RotateCw} onClick={stock.retry}>
                                Tentar de novo
                            </Button>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {!readOnly && (
                <div className="space-y-3">
                    <SearchField label="Buscar produto" value={busca} onValueChange={setBusca} placeholder="Buscar por nome ou código…" />
                    {((list.data?.categorias ?? []).length > 0 || stock.enabled) && (
                        <div className="flex flex-wrap gap-2" role="group" aria-label="Categorias">
                            {stock.enabled && !stock.error && (
                                <ToggleChip active={comEstoque} onToggle={() => setComEstoque((current) => !current)}>
                                    Com estoque
                                </ToggleChip>
                            )}
                            {(list.data?.categorias ?? []).map((categoria) => (
                                <ToggleChip key={categoria} active={categorias.includes(categoria)} onToggle={() => setCategorias((current) => toggleIn(current, categoria))}>
                                    {categoria}
                                </ToggleChip>
                            ))}
                        </div>
                    )}
                    {list.isLoading ? (
                        <Skeleton shape="rect" className="h-40" />
                    ) : list.isError ? (
                        <ErrorState title="Não foi possível carregar os produtos" onRetry={() => void list.refetch()} />
                    ) : items.length === 0 ? (
                        <EmptyState icon={Package} title="Nenhum produto ativo encontrado" description="Ajuste a busca ou as categorias." />
                    ) : (
                        <ul className="divide-y rounded-md border" aria-label="Produtos ativos">
                            <AnimatePresence initial={false}>
                                {items.map((product) => {
                                    const checked = selected.has(product.id)
                                    return (
                                        <motion.li key={product.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit">
                                            <button
                                                type="button"
                                                role="checkbox"
                                                aria-checked={checked}
                                                onClick={() => onChange(checked ? value.filter((id) => id !== product.id) : [...value, product.id])}
                                                className={cn("flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors", checked ? "bg-primary/5" : "hover:bg-muted/50")}
                                            >
                                                <ProductOptionRow
                                                    imagemUrl={product.imagemUrl}
                                                    nome={product.nome}
                                                    sku={product.sku}
                                                    detail={product.categoria || undefined}
                                                    aside={
                                                        <span className="flex items-center gap-2">
                                                            {stock.warning(product.id) && <StockStatusBadge situacao={stock.warning(product.id)!.selo} />}
                                                            <span className="font-mono text-xs tabular-nums">{formatUnitPrice(product.precoUf.valor ?? 0)}</span>
                                                            {checked ? <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden /> : <span className="h-4 w-4 rounded-full border" aria-hidden />}
                                                        </span>
                                                    }
                                                />
                                            </button>
                                        </motion.li>
                                    )
                                })}
                            </AnimatePresence>
                        </ul>
                    )}
                    {hidden > 0 && <p className="text-xs text-muted-foreground">Mais {hidden.toLocaleString("pt-BR")} produtos: refine a busca para encontrá-los.</p>}
                </div>
            )}
        </div>
    )
}
