import type { QuotableOffersDto } from "@/features/offers/types"

/** Linha exibida no editor de cotação (o formulário guarda só oferta, item e quantidade). */
export interface QuoteLineInfo {
    descricao: string
    unidade: string
    preco: number
    /** UF do preço (`"*"` = Todas as UFs); `null` em itens de cotações antigas. */
    uf: string | null
}

interface FormLine {
    id?: string
    offerId: string
    offerItemId: string
}

/** Chave da linha: o id do item já cotado ou a oferta + item para o novo. */
export const lineKey = (item: FormLine) => item.id ?? `novo-${item.offerId}-${item.offerItemId}`

/**
 * Troca da filial da venda (ADR 0004): reprecifica cada linha pelas ofertas cotáveis da nova filial
 * (preço já na UF dela) e aponta, pelo índice, as que saem — oferta que não vale lá ou produto sem
 * preço na UF. O servidor recalcula igual ao salvar.
 */
export function repriceQuoteLines(itens: readonly FormLine[], quotable: QuotableOffersDto): { lines: Record<string, QuoteLineInfo>; gone: number[] } {
    const lines: Record<string, QuoteLineInfo> = {}
    const gone: number[] = []
    itens.forEach((item, index) => {
        const found = quotable.ofertas.find((offer) => offer.id === item.offerId)?.itens.find((line) => line.id === item.offerItemId)
        if (found) lines[lineKey(item)] = { descricao: `${found.sku} · ${found.nome}`, unidade: found.unidade, preco: found.preco, uf: quotable.filialVenda?.uf ?? "*" }
        else gone.push(index)
    })
    return { lines, gone }
}
