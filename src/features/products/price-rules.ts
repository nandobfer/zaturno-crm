import { BASE_CONDITION } from "./pricing"

/**
 * Regras de preço, puras: as mesmas na tela, na API da tela, nas planilhas, na API de entrada, nas
 * ofertas, na cotação e nas campanhas. Preço definido = qualquer valor ≥ 0 (R$ 0,00 = grátis, ZC-35);
 * sem preço = `null`/ausente. Produto ativo precisa de preço à vista (pode ser R$ 0,00); nas demais
 * condições, vazio = sem preço e 0 é recusado no produto ativo. Produto inativo pode ficar com R$ 0,00.
 */

export const ACTIVE_PRICE_MESSAGE = "Informe o preço do produto ativo (R$ 0,00 = grátis)"
export const PRICE_POSITIVE_MESSAGE = "Informe um preço maior que R$ 0,00 ou deixe vazio"

/** Preço definido, que pode ser vendido (cotação, campanha, oferta): ≥ 0; R$ 0,00 = grátis (brinde). */
export const isSellablePrice = (valor: number | null | undefined): valor is number => typeof valor === "number" && Number.isFinite(valor) && valor >= 0

/** Erro do preço à vista de Todas as UFs para o produto, ou `null`: o ativo precisa de preço (0 = grátis). */
export function activeBasePriceIssue(ativo: boolean, preco: number | null | undefined): string | null {
    return ativo && !isSellablePrice(preco) ? ACTIVE_PRICE_MESSAGE : null
}

export type PriceValuesResult = { valores: Record<string, number> } | { erro: string; chave: string }

/**
 * Valores de uma linha de preço (UF + dia) depois da regra: `null`/ausente sai (sem preço). O à vista
 * (base) aceita 0 = grátis. Produto ativo: 0 nas demais condições é recusado (a chave diz qual; a
 * primeira na ordem dos valores). Produto inativo: as demais condições com 0 saem (sem preço).
 */
export function priceValuesRule(valores: Readonly<Record<string, number | null | undefined>>, ativo: boolean): PriceValuesResult {
    const result: Record<string, number> = {}
    for (const [chave, valor] of Object.entries(valores)) {
        if (typeof valor !== "number") continue
        if (valor <= 0 && chave !== BASE_CONDITION) {
            if (ativo) return { erro: PRICE_POSITIVE_MESSAGE, chave }
            continue
        }
        result[chave] = valor
    }
    return { valores: result }
}
