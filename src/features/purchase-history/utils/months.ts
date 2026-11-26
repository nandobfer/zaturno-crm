/**
 * Meses do histórico de compras (issue #125): `AAAA-MM` no fuso de Brasília. "Últimos N meses" =
 * o mês corrente (parcial) mais os N−1 meses completos anteriores.
 */

const monthFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" })

export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

/** Mês corrente em Brasília (`AAAA-MM`). */
export function currentMonth(now: Date = new Date()): string {
    const parts = Object.fromEntries(monthFormatter.formatToParts(now).map((part) => [part.type, part.value]))
    return `${parts.year}-${parts.month}`
}

/** `mes` somado de `delta` meses (negativo volta). */
export function addMonths(mes: string, delta: number): string {
    const [year, month] = mes.split("-").map(Number) as [number, number]
    const index = year * 12 + (month - 1) + delta
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`
}

/** Primeiro mês da janela dos últimos `meses` meses (inclusive). */
export function windowStart(meses: number, now: Date = new Date()): string {
    return addMonths(currentMonth(now), -(Math.max(1, meses) - 1))
}

/** Mês da coluna "Mês" da planilha (`mm/aaaa`, `aaaa-mm` ou data do Excel) → `AAAA-MM`; `null` = inválido. */
export function parseMonth(value: unknown): string | null {
    if (value instanceof Date && !Number.isNaN(value.getTime())) return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}`
    const text = String(value ?? "").trim()
    const br = /^(\d{1,2})\/(\d{4})$/.exec(text)
    const candidate = br ? `${br[2]}-${br[1]!.padStart(2, "0")}` : text
    return MONTH_PATTERN.test(candidate) ? candidate : null
}

const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" })

/** Dia corrente em Brasília (`AAAA-MM-DD`). */
export function currentDay(now: Date = new Date()): string {
    return dayFormatter.format(now)
}

/** `AAAA-MM-DD` → meia-noite UTC (data sem hora; as telas leem o dia em UTC). */
export const purchaseDayDate = (dia: string) => new Date(`${dia}T00:00:00Z`)

/** Data da última compra (`AAAA-MM-DD`) vale só se existe, cai dentro do mês do agregado e não passa de hoje (Brasília). */
export function purchaseDayInMonth(dia: string, mes: string, now: Date = new Date()): boolean {
    const date = purchaseDayDate(dia)
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== dia) return false
    return dia.slice(0, 7) === mes && dia <= currentDay(now)
}

/** `AAAA-MM` → `mm/aaaa` (telas e mensagens). */
export function formatMonth(mes: string): string {
    const [year, month] = mes.split("-")
    return `${month}/${year}`
}
