import { normalizeSearch } from "@/features/clients/utils/search"
import type { CatalogProduct } from "../engine/types"

/**
 * Substituto quando falta estoque (issue #285), módulo PURO. A empresa escolhe os atributos que o
 * substituto precisa manter (ex.: Medida e Aplicação); o código só devolve produtos com os MESMOS
 * valores em todos eles — medida diferente nunca passa, não importa o que o modelo ache.
 */

/** Valor de um atributo do produto pelo rótulo (sem diferenciar acento e caixa). */
export function attributeValue(product: Pick<CatalogProduct, "atributos">, label: string): string | null {
    const entry = Object.entries(product.atributos).find(([key]) => normalizeSearch(key) === normalizeSearch(label))
    return entry && entry[1].trim() ? entry[1] : null
}

/** Valores de referência pelos rótulos configurados; `null` = falta algum (sem referência completa, sem substituto). */
export function referenceValues(source: Record<string, string>, labels: readonly string[]): Record<string, string> | null {
    const out: Record<string, string> = {}
    for (const label of labels) {
        const value = attributeValue({ atributos: source }, label)
        if (!value) return null
        out[label] = value
    }
    return out
}

/** Produtos (exceto a referência) com os mesmos valores em TODOS os atributos configurados. */
export function substituteCandidates(products: readonly CatalogProduct[], reference: Record<string, string>, excludeId: string | null): CatalogProduct[] {
    const labels = Object.keys(reference)
    if (labels.length === 0) return []
    return products.filter((product) => product.id !== excludeId && labels.every((label) => {
        const value = attributeValue(product, label)
        return value !== null && normalizeSearch(value) === normalizeSearch(reference[label]!)
    }))
}

/** O produto mantém os valores da referência? (conferência do que o modelo escolheu como substituto). */
export function keepsReference(product: Pick<CatalogProduct, "atributos">, reference: Record<string, string>): boolean {
    return Object.entries(reference).every(([label, value]) => {
        const own = attributeValue(product, label)
        return own !== null && normalizeSearch(own) === normalizeSearch(value)
    })
}
