"use client"

import { useMemo } from "react"
import { quoteItemStock, type QuoteItemStock } from "../utils/quote-stock"
import { useStockAccess, useStockLookup } from "./useStock"
import { useStockRealtime } from "./useStockRealtime"

export interface QuoteStockView {
    enabled: boolean
    item(productId: string | undefined, quantidade: number): QuoteItemStock | null
}

/**
 * Estoque dos itens da cotação (issue #116, seção 4). Olha a filial da venda (a do cliente, por
 * padrão); as demais filiais aparecem em "Disponível em outras filiais". Só aviso: nada bloqueia.
 */
export function useQuoteStock(productIds: readonly string[], { clientId, filialId }: { clientId: string | null; filialId: string | null }): QuoteStockView {
    const access = useStockAccess()
    const lookup = useStockLookup(productIds, { clienteId: clientId, enabled: access.enabled })
    useStockRealtime()
    return useMemo(() => {
        const data = access.enabled ? lookup.data : undefined
        const rows = new Map((data?.items ?? []).map((row) => [row.productId, row]))
        const branch = filialId ?? data?.clienteFilialId ?? null
        return {
            enabled: Boolean(data?.ativo),
            item: (productId, quantidade) => (data?.ativo && productId ? quoteItemStock(quantidade, rows.get(productId), data.filiais, branch) : null),
        }
    }, [access.enabled, lookup.data, filialId])
}
