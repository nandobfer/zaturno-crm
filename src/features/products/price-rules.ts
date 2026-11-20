import { BASE_CONDITION } from "./pricing"

/**
 * Regras de preço maior que zero (GO-DEV-763, #54), puras: as mesmas na tela, na API da tela, nas
 * planilhas e na API de entrada. Produto ativo precisa de preço à vista maior que R$ 0,00; em cada
 * UF e condição, vazio = sem preço e 0 é recusado. Produto inativo pode ficar com R$ 0,00.
 */

export const ACTIVE_PRICE_MESSAGE = "Produto ativo precisa de preço maior que R$ 0,00"
export const PRICE_POSITIVE_MESSAGE = "Informe um preço maior que R$ 0,00 ou deixe vazio"

/** Preço que pode ser vendido (cotação, campanha, oferta): maior que zero. */
export const isSellablePrice = (valor: number | null | undefined): valor is number => typeof valor === "number" && valor > 0

/** Erro do preço à vista de Todas as UFs para o produto, ou `null`. */
export function activeBasePriceIssue(ativo: boolean, preco: number | null | undefined): string | null {
    return ativo && !isSellablePrice(preco) ? ACTIVE_PRICE_MESSAGE : null
}

export type PriceValuesResult = { valores: Record<string, number> } | { erro: string; chave: string }

/**
 * Valores de uma linha de preço (UF + dia) depois da regra: `null`/ausente sai (sem preço). Produto
 * ativo: qualquer 0 é recusado (a chave diz qual condição; a primeira na ordem dos valores). Produto inativo: 0 fica só no à vista
 * (as demais condições com 0 saem, como sempre).
 */
export function priceValuesRule(valores: Readonly<Record<string, number | null | undefined>>, ativo: boolean): PriceValuesResult {
    const result: Record<string, number> = {}
    for (const [chave, valor] of Object.entries(valores)) {
        if (typeof valor !== "number") continue
        if (valor <= 0) {
            if (ativo) return { erro: PRICE_POSITIVE_MESSAGE, chave }
            if (chave !== BASE_CONDITION) continue
        }
        result[chave] = valor
    }
    return { valores: result }
}
