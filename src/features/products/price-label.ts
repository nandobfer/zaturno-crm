/** Rótulo do preço unitário (ZC-35): R$ 0,00 = "Grátis"; os demais em reais. Totais continuam em R$. */
export const FREE_PRICE_LABEL = "Grátis"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

export const isFreePrice = (valor: number | null | undefined): boolean => valor === 0

export function formatUnitPrice(valor: number): string {
    return isFreePrice(valor) ? FREE_PRICE_LABEL : brl(valor)
}
