/** Formatação dos painéis da fonte na ficha (pt-BR). */

/** Props comuns dos cartões: o cliente e, da situação da fonte, o nome e a legenda ("{fonte} · dado de ontem"). */
export interface PanelCardProps {
    clientId: string
    fonte: string
    legenda: string
}

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const quantity = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 })

export const formatMoney = (value: number) => currency.format(value)
export const formatQuantity = (value: number) => quantity.format(value)

/**
 * Data sem hora vinda da fonte, como meia-noite em UTC (`2026-09-28T00:00:00Z`); formatada no fuso de Brasília cairia no dia anterior. Lê o dia em UTC.
 */
export function formatDay(iso: string | null): string {
    if (!iso) return "—"
    const [year, month, day] = new Date(iso).toISOString().slice(0, 10).split("-")
    return `${day}/${month}/${year}`
}
