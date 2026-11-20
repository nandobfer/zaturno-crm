import type { Discount } from "../constants"
import { isSimpleLines, ufLabel, type OfferLine } from "../lines"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

export function discountLabel(desconto: Discount): string {
    if (desconto.tipo === "percentual") return `${desconto.valor.toLocaleString("pt-BR")}% de desconto`
    if (desconto.tipo === "valor") return `${brl(desconto.valor)} de desconto`
    return "Preço promocional"
}

/** Desconto curto do à vista: "10%", "- R$ 50,00", "R$ 1.420,00" ou "tabela". */
export function shortDiscount(desconto: Discount | null): string {
    if (!desconto) return "tabela"
    if (desconto.tipo === "percentual") return `${desconto.valor.toLocaleString("pt-BR")}%`
    return desconto.tipo === "valor" ? `- ${brl(desconto.valor)}` : brl(desconto.valor)
}

/**
 * Resumo das linhas de preço do produto na oferta (#267): no caso simples, o desconto ("10% de
 * desconto"); senão as UFs e o que cada uma tem ("Todas as UFs: 10% · PR: R$ 1.420,00, 6X R$ 255,00").
 */
export function linesSummary(linhas: readonly OfferLine[], rotulos: Readonly<Record<string, string>> = {}): string {
    if (linhas.length === 0) return "Sem preço na oferta"
    if (isSimpleLines(linhas)) return discountLabel(linhas[0]!.desconto!)
    return linhas
        .map((line) => {
            const parts = [`à vista ${shortDiscount(line.desconto)}`, ...Object.entries(line.condicoes).map(([chave, valor]) => `${rotulos[chave] ?? chave} ${brl(valor)}`)]
            return `${ufLabel(line.uf)}: ${parts.join(", ")}`
        })
        .join(" · ")
}

/** Resumo bem curto para a linha do item: "3 UFs · à vista e 2 condições". */
export function linesShortSummary(linhas: readonly OfferLine[]): string {
    const ufs = linhas.length === 1 ? ufLabel(linhas[0]!.uf) : `${linhas.length} linhas de preço`
    const conditions = new Set(linhas.flatMap((line) => Object.keys(line.condicoes))).size
    const avista = linhas.some((line) => line.desconto)
    const what = [avista ? "à vista" : null, conditions ? `${conditions} ${conditions === 1 ? "condição" : "condições"}` : null].filter(Boolean).join(" e ")
    return what ? `${ufs} · ${what}` : ufs
}
