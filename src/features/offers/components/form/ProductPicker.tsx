"use client"

import { useDeferredValue, useState, type ReactNode } from "react"
import { Button } from "@/components/zaturno/button"
import { SearchPicker } from "@/components/crm/search-picker"
import { useProductOptions, type ProductOptionDto } from "@/features/products/hooks/useProducts"
import { ProductThumb } from "@/features/products/components/ProductThumb"
import { allUfsPriceOn, formatStoredPrice } from "@/features/products/price-label"
import { todayBrasilia } from "../../pricing"

interface ProductPickerProps {
    /** Produtos já na oferta (não aparecem como opção). */
    selected: ReadonlySet<string>
    onPick: (product: ProductOptionDto) => void
    disabled?: boolean
    /** Texto do botão (padrão "Adicionar produto"); reutilizado nos produtos afins do Classificador. */
    triggerLabel?: string
    /** Motivo do bloqueio do produto inativo (padrão: o das ofertas). */
    inactiveReason?: string
}

/** Linha de produto nas buscas (foto, nome, SKU e um complemento à direita, como o preço). */
export function ProductOptionRow({ imagemUrl, nome, sku, detail, aside }: { imagemUrl: string | null; nome: string; sku: string; detail?: string; aside: ReactNode }) {
    return (
        <>
            <ProductThumb url={imagemUrl} className="h-8 w-8" />
            <span className="min-w-0 flex-1">
                <span className="block truncate">{nome}</span>
                <span className="font-mono text-[11px] text-muted-foreground">
                    {sku}
                    {detail && ` · ${detail}`}
                </span>
            </span>
            <span className="shrink-0">{aside}</span>
        </>
    )
}

/** Busca de produtos para incluir na oferta (nome ou SKU, no servidor; inativos aparecem bloqueados). */
export function ProductPicker({ selected, onPick, disabled, triggerLabel = "Adicionar produto", inactiveReason = "Produto inativo não entra em ofertas" }: ProductPickerProps) {
    const [open, setOpen] = useState(false)
    const [busca, setBusca] = useState("")
    const deferred = useDeferredValue(busca.trim())
    const options = useProductOptions(deferred, [], open)
    const items = (options.data ?? []).filter((product) => !selected.has(product.id))

    return (
        <SearchPicker
            trigger={
                <Button iconBefore="plus" disabled={disabled}>
                    {triggerLabel}
                </Button>
            }
            items={items}
            getKey={(product) => product.id}
            onPick={onPick}
            onSearchChange={setBusca}
            onOpenChange={setOpen}
            disabledReason={(product) => (product.ativo ? false : inactiveReason)}
            renderItem={(product) => (
                <ProductOptionRow
                    imagemUrl={product.imagemUrl}
                    nome={product.nome}
                    sku={product.sku}
                    detail={product.ativo ? undefined : "inativo"}
                    aside={<span className="font-mono text-xs tabular-nums">{formatStoredPrice(allUfsPriceOn(product.precosBase, todayBrasilia()))}</span>}
                />
            )}
            loading={options.isLoading}
            fetching={options.isFetching}
            disabled={disabled}
            align="end"
            // Junto ao botão e dentro do conteúdo: nunca por cima do menu lateral (#78).
            boundaryId="main-content"
            placeholder="Buscar por nome ou SKU..."
            searchLabel="Buscar produto"
            listLabel="Produtos"
            emptyText="Nenhum produto disponível"
            emptySearchText="Nenhum produto encontrado"
            loadingText="Carregando produtos…"
        />
    )
}
