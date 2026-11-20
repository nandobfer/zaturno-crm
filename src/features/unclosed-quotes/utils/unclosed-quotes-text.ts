import { format, parseISO } from "date-fns"
import { UNCLOSED_PERIOD_SHORTCUT_LABEL, UNCLOSED_REASON_LABEL } from "../constants"
import type { UnclosedQuoteFilter } from "../schemas"

/** Textos do filtro "Cotação não fechada" (resumo da campanha, painel de filtros e público pronto) — PURO. */

export const UNCLOSED_FILTER_LABEL = "Cotação não fechada"

const dateBr = (value: string) => format(parseISO(value), "dd/MM/yyyy")
const plural = (count: number, singular: string, pluralForm: string) => `${count.toLocaleString("pt-BR")} ${count === 1 ? singular : pluralForm}`

/** "R$ 10.000,00" (espaço comum, para o texto ser o mesmo em qualquer ambiente). */
export const moneyBr = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ")

/** Situação e motivo: "perdidas por Preço acima do esperado", "vencidas" ou "perdidas e vencidas". */
function situationText(filter: UnclosedQuoteFilter): string {
    if (filter.motivos?.length) return `perdidas por ${filter.motivos.map((reason) => UNCLOSED_REASON_LABEL[reason]).join(", ")}`
    const situations = filter.situacoes ?? []
    if (situations.length === 1) return situations[0] === "perdida" ? "perdidas" : "vencidas"
    return "perdidas e vencidas"
}

function periodText(period: UnclosedQuoteFilter["periodo"]): string | null {
    if (!period) return null
    if (period.atalho) return UNCLOSED_PERIOD_SHORTCUT_LABEL[period.atalho].toLowerCase()
    if (period.de && period.ate) return `de ${dateBr(period.de)} a ${dateBr(period.ate)}`
    return null
}

function valueText(value: UnclosedQuoteFilter["valor"]): string | null {
    if (!value) return null
    if (value.de !== null && value.ate !== null) return `entre ${moneyBr(value.de)} e ${moneyBr(value.ate)}`
    if (value.de !== null) return `acima de ${moneyBr(value.de)}`
    return value.ate !== null ? `até ${moneyBr(value.ate)}` : null
}

/**
 * Os recortes em pt-BR, sem o rótulo. Ex.: "perdidas por Preço acima do esperado, últimos 90 dias, acima de
 * R$ 10.000,00". `productName` dá o nome do produto (até dois); sem nome, a quantidade.
 */
export function unclosedQuoteText(filter: UnclosedQuoteFilter, productName?: (id: string) => string | undefined): string {
    const ids = filter.productIds ?? []
    const names = ids.map((id) => productName?.(id))
    const products = ids.length === 0 ? null : ids.length <= 2 && names.every(Boolean) ? `produtos ${names.join(", ")}` : plural(ids.length, "produto", "produtos")
    return [situationText(filter), periodText(filter.periodo), valueText(filter.valor), products].filter(Boolean).join(", ")
}

/** Frase completa, como no resumo da campanha: "Cotação não fechada: perdidas por …". */
export const unclosedQuoteSentence = (filter: UnclosedQuoteFilter, productName?: (id: string) => string | undefined) => `${UNCLOSED_FILTER_LABEL}: ${unclosedQuoteText(filter, productName)}`
