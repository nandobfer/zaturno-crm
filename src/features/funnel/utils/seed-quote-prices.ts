import { ALL_UFS, BASE_CONDITION, type ProductPriceEntry } from "@/features/products/pricing"

/**
 * Preços dos produtos de TESTE das cotações (`scripts/seed-produtos-cotacao.ts`), no formato por UF
 * com vigência (ADR 0004). Só para o banco local de desenvolvimento.
 */
export interface SeedPrice {
    /** Preço de "Todas as UFs". */
    preco: number
    /** Preço diferente na UF da filial de teste (a cotação por essa filial usa este). */
    precoUf?: number
    /** Sem preço na UF da filial de teste nem em "Todas as UFs": a cotação por ela recusa o produto. */
    semPrecoNaUf?: boolean
}

/** UF usada quando o produto só tem preço "em outra UF". */
const otherUf = (uf: string | null) => (uf === "SP" ? "MG" : "SP")

export function seedPriceRows(seed: SeedPrice, filialUf: string | null, desde: Date): ProductPriceEntry[] {
    const row = (uf: string, valor: number): ProductPriceEntry => ({ uf, vigenteDesde: desde, valores: { [BASE_CONDITION]: valor } })
    if (seed.semPrecoNaUf) return [row(otherUf(filialUf), seed.preco)]
    const rows = [row(ALL_UFS, seed.preco)]
    if (seed.precoUf !== undefined && filialUf) rows.push(row(filialUf, seed.precoUf))
    return rows
}
