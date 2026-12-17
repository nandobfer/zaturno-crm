import { formatValue, NO_DATA, type ValueFormat } from "@/features/dashboard/utils/format"
import { SUMMABLE_FORMATS, type ReportFormat } from "../constants"
import type { ReportCell, ReportColumn, ReportSection } from "../types"

/** Formatação do relatório: a mesma do dashboard (pt-BR), para o número do PDF ser o número da tela. */

const DASHBOARD_FORMAT: Partial<Record<ReportFormat, ValueFormat>> = {
    numero: "number",
    moeda: "brl",
    percentual: "percent",
    quantidade: "quantity",
    minutos: "minutes",
}

const OFFSET_MS = -3 * 3_600_000

/** Dia em Brasília (`dd/MM/yyyy`) de uma data ou de um texto ISO/`AAAA-MM-DD`. */
export function formatDayBr(value: Date | string): string {
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const [y, m, d] = value.split("-")
        return `${d}/${m}/${y}`
    }
    const date = typeof value === "string" ? new Date(value) : value
    if (Number.isNaN(date.getTime())) return String(value)
    const local = new Date(date.getTime() + OFFSET_MS)
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${pad(local.getUTCDate())}/${pad(local.getUTCMonth() + 1)}/${local.getUTCFullYear()}`
}

/** Dia em Brasília no formato `AAAA-MM-DD` (texto nesse formato volta igual). */
export function isoDayBr(value: Date | string): string | null {
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
    const date = typeof value === "string" ? new Date(value) : value
    if (Number.isNaN(date.getTime())) return null
    return new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 10)
}

/** Data e hora em Brasília (`dd/MM/yyyy HH:mm`). */
export function formatDateTimeBr(date: Date): string {
    const local = new Date(date.getTime() + OFFSET_MS)
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${formatDayBr(date)} ${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`
}

/** Valor formatado; ausência de dado vira o `empty` (tabela: "—"; indicador: "sem dado"). */
export function formatReportValue(value: ReportCell, formato: ReportFormat, empty = "—"): string {
    if (value === null || value === undefined || value === "") return empty
    if (typeof value === "string") return formato === "data" ? formatDayBr(value) : value
    if (formato === "texto") return String(value)
    if (formato === "data") return formatDayBr(new Date(value))
    return formatValue(value, DASHBOARD_FORMAT[formato] ?? "number")
}

export const indicatorText = (value: ReportCell, formato: ReportFormat) => formatReportValue(value, formato, NO_DATA)

/**
 * Seção de tabela com a linha de total CALCULADA aqui (nunca informada pelo modelo): soma das colunas marcadas
 * `totalizar` com formato somável; a primeira coluna de texto leva "Total".
 */
export function tableSection(titulo: string, colunas: ReportColumn[], linhas: ReportCell[][], observacao: string | null = null): Extract<ReportSection, { tipo: "tabela" }> {
    const summed = colunas.map((column) => Boolean(column.totalizar) && SUMMABLE_FORMATS.has(column.formato))
    let total: ReportCell[] | null = null
    if (summed.some(Boolean) && linhas.length > 0) {
        total = colunas.map((_, index) => {
            if (!summed[index]) return null
            return linhas.reduce<number>((sum, row) => sum + (typeof row[index] === "number" ? (row[index] as number) : 0), 0)
        })
        const labelIndex = colunas.findIndex((column, index) => column.formato === "texto" && !summed[index])
        if (labelIndex >= 0) total[labelIndex] = "Total"
    }
    return { tipo: "tabela", titulo, colunas, linhas, total, observacao }
}
