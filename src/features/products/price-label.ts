import { ALL_UFS, type BasePriceRow } from "./pricing"

/** Rótulo do preço unitário (ZC-35): R$ 0,00 = "Grátis"; os demais em reais. Totais continuam em R$. */
export const FREE_PRICE_LABEL = "Grátis"
export const NO_PRICE_LABEL = "sem preço"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

export const isFreePrice = (valor: number | null | undefined): boolean => valor === 0

export function formatUnitPrice(valor: number): string {
    return isFreePrice(valor) ? FREE_PRICE_LABEL : brl(valor)
}

/** Preço que pode faltar: `null` = "sem preço"; 0 = "Grátis". */
export const formatStoredPrice = (valor: number | null): string => (valor === null ? NO_PRICE_LABEL : formatUnitPrice(valor))

/**
 * À vista de "Todas as UFs" que vale no dia (`yyyy-MM-dd`) pela linha do tempo `precosBase`; `null` = sem
 * preço. Diferente de `ProductDto.preco`/`ProductOptionDto.preco` (`basePrice`), que dão 0 sem preço.
 */
export function allUfsPriceOn(rows: readonly BasePriceRow[], day: string): number | null {
    let best: BasePriceRow | null = null
    for (const row of rows) if (row.uf === ALL_UFS && row.desde <= day && (!best || row.desde > best.desde)) best = row
    return best?.valor ?? null
}
