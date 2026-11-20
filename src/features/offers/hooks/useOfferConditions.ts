"use client"

import { useMemo } from "react"
import { usePaymentConditions } from "@/features/products/hooks/usePaymentConditions"
import type { PaymentConditionDto } from "@/features/products/types"

export type OfferCondition = Pick<PaymentConditionDto, "chave" | "rotulo" | "parcelas" | "valorInformado">

/**
 * Condições ativas da empresa além do à vista (as colunas das parcelas nas linhas de preço da oferta,
 * #267) e o nome de cada uma pela chave (mensagens das conferências).
 */
export function useOfferConditions(enabled = true) {
    const query = usePaymentConditions(enabled)
    return useMemo(() => {
        const conditions: OfferCondition[] = (query.data ?? []).filter((item) => !item.base && !item.arquivado)
        // Chaves gravadas em ofertas com condição já arquivada continuam com o nome nas mensagens.
        const rotulos = Object.fromEntries((query.data ?? []).filter((item) => !item.base).map((item) => [item.chave, item.rotulo]))
        return { conditions, rotulos, isLoading: query.isLoading }
    }, [query.data, query.isLoading])
}
