import { addDays, endOfMonth, format, parseISO, startOfMonth, subMonths } from "date-fns"
import { ptBR } from "date-fns/locale"
import { brasiliaDay } from "@/features/offers/constants"

/**
 * Filtro "Período de compra" do segmento (#197) — módulo PURO.
 * - **Comprou entre**: ao menos uma compra no intervalo, pelo histórico de compras, que é MENSAL: as datas
 *   contam os meses inteiros que tocam (decisão D1 da GO-DEV-881).
 * - **Última compra entre**: a compra mais recente (`Client.ultimaCompraEm`) no intervalo.
 * - **Sem compra desde**: já comprou, mas a última compra é anterior à data.
 * Os atalhos preenchem as datas; o público pronto guarda o atalho e calcula as datas ao ser aplicado.
 */

export const PURCHASE_PERIOD_MODES = ["comprou_entre", "ultima_compra_entre", "sem_compra_desde"] as const
export type PurchasePeriodMode = (typeof PURCHASE_PERIOD_MODES)[number]

export const PURCHASE_PERIOD_MODE_LABEL: Record<PurchasePeriodMode, string> = {
    comprou_entre: "Comprou entre",
    ultima_compra_entre: "Última compra entre",
    sem_compra_desde: "Sem compra desde",
}

export const RANGE_SHORTCUTS = ["ultimos_30_dias", "ultimos_90_dias", "ultimos_6_meses", "ultimos_12_meses", "mesmo_mes_ano_passado"] as const
export const SINCE_SHORTCUTS = ["mais_30_dias", "mais_60_dias", "mais_90_dias", "mais_180_dias", "mais_365_dias"] as const
export const PURCHASE_PERIOD_SHORTCUTS = [...RANGE_SHORTCUTS, ...SINCE_SHORTCUTS] as const
export type PurchasePeriodShortcut = (typeof PURCHASE_PERIOD_SHORTCUTS)[number]

export const PURCHASE_PERIOD_SHORTCUT_LABEL: Record<PurchasePeriodShortcut, string> = {
    ultimos_30_dias: "Últimos 30 dias",
    ultimos_90_dias: "Últimos 90 dias",
    ultimos_6_meses: "Últimos 6 meses",
    ultimos_12_meses: "Últimos 12 meses",
    mesmo_mes_ano_passado: "Mesmo mês do ano passado",
    mais_30_dias: "Há mais de 30 dias",
    mais_60_dias: "Há mais de 60 dias",
    mais_90_dias: "Há mais de 90 dias",
    mais_180_dias: "Há mais de 180 dias",
    mais_365_dias: "Há mais de 365 dias",
}

/** As datas vão até 24 meses atrás. */
export const PURCHASE_PERIOD_MAX_MONTHS = 24

export interface PurchasePeriod {
    modo: PurchasePeriodMode
    /** `yyyy-MM-dd`; em "Sem compra desde", a data. */
    de?: string | null
    /** `yyyy-MM-dd` (não usado em "Sem compra desde"). */
    ate?: string | null
    /** Atalho escolhido (rótulo na campanha; no público pronto, calculado ao aplicar). */
    atalho?: PurchasePeriodShortcut | null
}

const DAY = "yyyy-MM-dd"
const day = (date: Date) => format(date, DAY)

/** Hoje em Brasília (`yyyy-MM-dd`). */
export const todayBrasilia = (now: Date = new Date()) => brasiliaDay(now)

export const shortcutsFor = (modo: PurchasePeriodMode): readonly PurchasePeriodShortcut[] => (modo === "sem_compra_desde" ? SINCE_SHORTCUTS : RANGE_SHORTCUTS)

/** Datas do atalho no dia `today` (`yyyy-MM-dd`). Ex.: "Mesmo mês do ano passado" em out/2026 = 01/10/2025 a 31/10/2025. */
export function resolveShortcut(atalho: PurchasePeriodShortcut, today: string): { de: string; ate: string | null } {
    const base = parseISO(today)
    switch (atalho) {
        case "ultimos_30_dias":
            return { de: day(addDays(base, -30)), ate: today }
        case "ultimos_90_dias":
            return { de: day(addDays(base, -90)), ate: today }
        case "ultimos_6_meses":
            return { de: day(subMonths(base, 6)), ate: today }
        case "ultimos_12_meses":
            return { de: day(subMonths(base, 12)), ate: today }
        case "mesmo_mes_ano_passado": {
            const month = subMonths(base, 12)
            return { de: day(startOfMonth(month)), ate: day(endOfMonth(month)) }
        }
        default:
            return { de: day(addDays(base, -Number(atalho.replace(/\D/g, "")))), ate: null }
    }
}

/** Período com as datas resolvidas (o atalho do público pronto vira datas no dia da aplicação). */
export function withResolvedDates(period: PurchasePeriod, today: string): PurchasePeriod {
    if (!period.atalho) return period
    const { de, ate } = resolveShortcut(period.atalho, today)
    return { ...period, de, ate: period.modo === "sem_compra_desde" ? null : ate }
}

/** Primeiro dia do calendário (24 meses atrás, o alcance do histórico). */
export const earliestDay = (today: string) => day(subMonths(parseISO(today), PURCHASE_PERIOD_MAX_MONTHS))

/**
 * Problemas das datas (mensagens pt-BR por campo); vazio = válido. O limite de 24 meses fica só no
 * calendário: uma data gravada que envelheceu continua válida (vale como "desde o início do histórico").
 */
export function purchasePeriodIssues(period: PurchasePeriod, today: string): Array<{ field: "de" | "ate"; message: string }> {
    const issues: Array<{ field: "de" | "ate"; message: string }> = []
    if (!period.de) issues.push({ field: "de", message: period.modo === "sem_compra_desde" ? "Informe a data" : "Informe a data De" })
    if (period.modo !== "sem_compra_desde" && !period.ate) issues.push({ field: "ate", message: "Informe a data Até" })
    if (period.de && period.de > today) issues.push({ field: "de", message: "A data não pode ser depois de hoje" })
    if (period.modo !== "sem_compra_desde" && period.ate) {
        if (period.ate > today) issues.push({ field: "ate", message: "Até não pode ser depois de hoje" })
        if (period.de && period.de > period.ate) issues.push({ field: "ate", message: "De não pode ser depois de Até" })
    }
    return issues
}

/** Meses (`AAAA-MM`) contados em "Comprou entre": os meses inteiros que as datas tocam. */
export function purchaseMonths(period: Pick<PurchasePeriod, "de" | "ate">): { de: string; ate: string } | null {
    if (!period.de || !period.ate) return null
    return { de: period.de.slice(0, 7), ate: period.ate.slice(0, 7) }
}

const dateBr = (value: string) => format(parseISO(value), "dd/MM/yyyy")
const monthBr = (mes: string) => format(parseISO(`${mes}-01`), "MMM/yyyy", { locale: ptBR }).replace(".", "")

/** Frase "quem entra" abaixo dos campos (com o intervalo efetivo em meses em "Comprou entre"). */
export function purchasePeriodSentence(period: PurchasePeriod): string {
    if (period.modo === "sem_compra_desde") return `Entra quem já comprou, mas não compra desde ${period.de ? dateBr(period.de) : "dd/mm/aaaa"}.`
    if (period.modo === "ultima_compra_entre") return "Entra quem teve a compra mais recente entre as datas. Quem comprou depois fica de fora."
    const months = purchaseMonths(period)
    const effective = months ? (months.de === months.ate ? ` Conta as compras de ${monthBr(months.de)} (o histórico é mensal).` : ` Conta as compras de ${monthBr(months.de)} a ${monthBr(months.ate)} (o histórico é mensal).`) : ""
    return `Entra quem fez ao menos uma compra entre as datas.${effective}`
}

/** Resumo curto (ex.: "Sem compra desde 01/08/2026", "Comprou entre 01/10/2025 e 31/10/2025"). */
export function purchasePeriodSummary(period: PurchasePeriod): string {
    const label = PURCHASE_PERIOD_MODE_LABEL[period.modo]
    const shortcut = period.atalho ? ` (${PURCHASE_PERIOD_SHORTCUT_LABEL[period.atalho].toLowerCase()})` : ""
    if (period.modo === "sem_compra_desde") return period.de ? `${label} ${dateBr(period.de)}${shortcut}` : period.atalho ? `${label}: ${PURCHASE_PERIOD_SHORTCUT_LABEL[period.atalho].toLowerCase()}` : label
    if (period.de && period.ate) return `${label} ${dateBr(period.de)} a ${dateBr(period.ate)}`
    return period.atalho ? `${label}: ${PURCHASE_PERIOD_SHORTCUT_LABEL[period.atalho].toLowerCase()}` : label
}

/** Dia (`yyyy-MM-dd`, Brasília) de uma data gravada; `null` sem data. */
export const purchaseDay = (value: Date | string | null | undefined): string | null => (value ? brasiliaDay(value) : null)

/** O cliente atende ao período pela última compra ("Última compra entre" e "Sem compra desde"). */
export function matchesLastPurchase(period: PurchasePeriod, ultimaCompra: string | null): boolean {
    if (!ultimaCompra || !period.de) return false
    if (period.modo === "sem_compra_desde") return ultimaCompra < period.de
    if (period.modo === "ultima_compra_entre") return Boolean(period.ate) && ultimaCompra >= period.de && ultimaCompra <= period.ate!
    return true
}
