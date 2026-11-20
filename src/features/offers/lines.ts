import { ALL_UFS } from "@/features/products/pricing"
import type { Discount } from "./constants"

/**
 * Linhas de preço de um produto na oferta (#267). Puro, sem Mongoose: servidor e telas usam as mesmas
 * funções.
 *
 * - Cada linha é de uma UF ou de "Todas as UFs" (`uf: "*"`) e tem o desconto do à vista (`null` = o
 *   à vista da tabela) e o valor final de cada condição além da base (`condicoes`, pela chave e no
 *   mesmo sentido do `valorInformado` dela: a parcela ou o total). Condição ausente = a da tabela.
 * - Na venda pela UF X vale a linha de X; sem ela, a de "Todas as UFs"; sem as duas, o produto não
 *   está na oferta em X. A linha da UF substitui a de "Todas as UFs" por inteiro.
 * - Oferta gravada antes das linhas tem só o `desconto` do item: vale como a linha "Todas as UFs".
 */

export interface OfferLine {
    uf: string
    desconto: Discount | null
    condicoes: Record<string, number>
}

/** Item como vem do banco ou do DTO: as linhas ou, nas ofertas antigas, só o desconto. */
export interface OfferLineSource {
    desconto?: Discount | null
    linhas?: readonly OfferLine[] | null
}

export const ufLabel = (uf: string) => (uf === ALL_UFS ? "Todas as UFs" : uf)

/** "Todas as UFs" primeiro, depois as UFs em ordem. */
export const sortLines = <T extends { uf: string }>(linhas: readonly T[]): T[] => [...linhas].sort((a, b) => (a.uf === b.uf ? 0 : a.uf === ALL_UFS ? -1 : b.uf === ALL_UFS ? 1 : a.uf.localeCompare(b.uf)))

/** Linhas do item (as gravadas ou a do desconto antigo), cópia limpa. */
export function itemLines(item: OfferLineSource): OfferLine[] {
    if (item.linhas?.length) return sortLines(item.linhas.map((line) => ({ uf: line.uf, desconto: line.desconto ? { tipo: line.desconto.tipo, valor: line.desconto.valor } : null, condicoes: { ...(line.condicoes ?? {}) } })))
    return item.desconto ? [{ uf: ALL_UFS, desconto: { tipo: item.desconto.tipo, valor: item.desconto.valor }, condicoes: {} }] : []
}

/** Uma linha "Todas as UFs" só com o desconto do à vista (o caso simples de antes das linhas). */
export const linesFromDiscount = (desconto: Discount): OfferLine[] => [{ uf: ALL_UFS, desconto: { ...desconto }, condicoes: {} }]

/** Linha que vale na venda pela UF (a da UF ou a de "Todas as UFs"), ou `null`. */
export function lineFor(linhas: readonly OfferLine[], uf: string): OfferLine | null {
    return linhas.find((line) => line.uf === uf) ?? linhas.find((line) => line.uf === ALL_UFS) ?? null
}

/** É o caso simples (só "Todas as UFs", com desconto à vista e sem condições)? */
export function isSimpleLines(linhas: readonly OfferLine[]): boolean {
    return linhas.length === 1 && linhas[0]!.uf === ALL_UFS && linhas[0]!.desconto !== null && Object.keys(linhas[0]!.condicoes).length === 0
}

/** Gravação do item: as linhas e, para leitura antiga, o desconto da linha "Todas as UFs". */
export function storedLines(linhas: readonly OfferLine[]): { desconto: Discount | null; linhas: OfferLine[] } {
    const sorted = itemLines({ linhas })
    return { desconto: sorted.find((line) => line.uf === ALL_UFS)?.desconto ?? null, linhas: sorted }
}

const sameDiscountValue = (a: Discount | null, b: Discount | null) => (a === null || b === null ? a === b : a.tipo === b.tipo && a.valor === b.valor)

export function sameLine(a: OfferLine | undefined, b: OfferLine | undefined): boolean {
    if (!a || !b) return a === b
    const keys = new Set([...Object.keys(a.condicoes), ...Object.keys(b.condicoes)])
    return a.uf === b.uf && sameDiscountValue(a.desconto, b.desconto) && [...keys].every((key) => a.condicoes[key] === b.condicoes[key])
}

/** As linhas são iguais (mesmas UFs e valores)? */
export function sameLines(a: readonly OfferLine[], b: readonly OfferLine[]): boolean {
    const left = sortLines(a)
    const right = sortLines(b)
    return left.length === right.length && left.every((line, index) => sameLine(line, right[index]))
}
