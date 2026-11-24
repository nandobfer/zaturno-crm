"use client"

import { useMemo } from "react"
import { useProducts, type ProductFilters } from "@/features/products/hooks/useProducts"
import { isSellablePrice } from "@/features/products/price-rules"
import type { ProductDto } from "@/features/products/types"
import { useStockRealtime } from "@/features/stock/hooks/useStockRealtime"
import type { BranchStockWarning } from "@/features/stock/utils/branch-warning"

const BASE: ProductFilters = { busca: "", categoria: [], situacao: [], oferta: "", uf: "*", ordem: "nome", campos: [], estoqueFilial: "", estoque: [] }

interface PickerDataInput {
    value: readonly string[]
    /** Filiais do segmento; `null` = todas. */
    filialIds: readonly string[] | null
    busca: string
    categorias: string[]
    comEstoque: boolean
}

/**
 * Dados do seletor de produtos da campanha (issue #153): o catálogo e os escolhidos vêm de
 * `listProducts` com o estoque nas filiais do segmento. "Com estoque" é aplicado no servidor, sobre o
 * catálogo inteiro (sem o limite de ids do `/stock/lookup`). `stock.error` = o estoque não pôde ser lido.
 */
export function useProductsPickerData({ value, filialIds, busca, categorias, comEstoque }: PickerDataInput) {
    useStockRealtime()
    const estoqueFiliais = useMemo(() => (filialIds ? [...filialIds].sort() : ["todas"]), [filialIds])
    const ids = useMemo(() => [...value].sort(), [value])
    const list = useProducts({ ...BASE, busca, categoria: categorias, situacao: ["ativo"], estoqueFiliais, comEstoque })
    const chosen = useProducts({ ...BASE, estoqueFiliais, ids }, ids.length > 0)

    const rows = new Map<string, ProductDto>()
    for (const product of [...(list.data?.items ?? []), ...(chosen.data?.items ?? [])]) rows.set(product.id, product)
    const enabled = Boolean(list.data?.estoqueCampanha ?? chosen.data?.estoqueCampanha)
    const error = Boolean(list.data?.estoqueCampanha?.erro || (ids.length > 0 && (chosen.data?.estoqueCampanha?.erro || (chosen.isError && enabled))))
    const selected = new Set(value)
    return {
        list,
        // `precoUf.valor` (UF `*`) distingue sem preço (`null`) de grátis (0, ZC-35); `product.preco` é 0 nos dois.
        sellable: (list.data?.items ?? []).filter((product) => isSellablePrice(product.precoUf.valor)),
        chosenItems: (chosen.data?.items ?? []).filter((product) => selected.has(product.id)),
        stock: {
            enabled,
            error,
            warning: (id: string): BranchStockWarning | null => (enabled && !error ? (rows.get(id)?.estoqueCampanha?.aviso ?? null) : null),
            retry: () => {
                void list.refetch()
                if (ids.length > 0) void chosen.refetch()
            },
        },
    }
}
