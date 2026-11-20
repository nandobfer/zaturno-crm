"use client"

import { useMemo } from "react"
import { useQueries } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { productKeys } from "@/features/products/hooks/useProducts"
import type { ProductOptionDto } from "@/features/products/types"
import type { SegmentInput } from "../schemas"

/** Limite de ids por consulta em `/products/options`. */
const CHUNK = 200

/** Ids dos produtos citados no segmento: regras de "Compra de produtos" (fora o atalho) e "Comprou o produto". */
export function segmentProductIds(segmento: SegmentInput | undefined): string[] {
    const filtros = segmento?.filtros
    const ids = (filtros?.compraProdutos ?? []).flatMap((rule) => ("productIds" in rule.produtos ? rule.produtos.productIds : []))
    return [...new Set([...ids, ...(filtros?.produtosComprados?.productIds ?? []), ...(filtros?.cotacaoNaoFechada?.productIds ?? [])])].sort()
}

/**
 * Nomes dos produtos do segmento (issue #153) para o resumo: Confirmar, aprovação e o painel lateral.
 * Até 5 regras × 50 produtos passam do limite de 200 ids: a busca vai em lotes. `productName`
 * devolve `undefined` enquanto carrega.
 */
export function useSegmentProductNames(segmento: SegmentInput | undefined) {
    const slug = useCompanySlug()
    const ids = segmentProductIds(segmento)
    const key = ids.join(",")
    const chunks = useMemo(() => {
        const list = key ? key.split(",") : []
        return Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, index) => list.slice(index * CHUNK, (index + 1) * CHUNK))
    }, [key])
    const results = useQueries({
        queries: chunks.map((chunk) => ({
            queryKey: productKeys.options(slug, "", chunk),
            queryFn: async () => unwrapApi((await api.get<ApiResponse<ProductOptionDto[]>>(`/${slug}/products/options`, { params: { ids: chunk.join(",") } })).data),
            enabled: Boolean(slug),
        })),
    })
    const names = new Map(results.flatMap((result) => result.data ?? []).map((item) => [item.id, item.nome]))
    return { productName: (id: string) => names.get(id), isLoading: results.some((result) => result.isLoading) }
}
