import * as XLSX from "xlsx"
import { MAX_IMPORT_ROWS, type RawImportRow } from "../types"

/**
 * Utilitários de planilha (adaptado de `features/pricing/utils/spreadsheet.ts` do Smart Desk).
 * Leitura/geração com `xlsx`; cabeçalhos normalizados sem acento e em minúsculas.
 */

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

export class SpreadsheetLimitError extends Error {
    constructor(readonly total: number) {
        super(
            `A planilha tem ${total.toLocaleString("pt-BR")} linhas e excede o limite de ${MAX_IMPORT_ROWS.toLocaleString("pt-BR")}. Divida o arquivo e importe em partes.`,
        )
        this.name = "SpreadsheetLimitError"
    }
}

export function normalizeText(value: string) {
    return value
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
}

/** Cabeçalho → chave estável (`"Razão Social"` → `razao_social`). */
export function normalizeHeader(value: string) {
    return normalizeText(value)
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
}

function normalizeCell(value: unknown): string | number | boolean | null {
    if (value === undefined || value === null) return null
    if (typeof value === "string") {
        const trimmed = value.trim()
        return trimmed === "" ? null : trimmed
    }
    if (typeof value === "number" || typeof value === "boolean") return value
    if (value instanceof Date) return value.toISOString()
    return String(value)
}

/** Converte a primeira aba em linhas cruas, ignorando linhas totalmente vazias. */
export function sheetToRows(workbook: XLSX.WorkBook): RawImportRow[] {
    const sheetName = workbook.SheetNames[0]
    if (!sheetName) return []
    const sheet = workbook.Sheets[sheetName]
    const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null, raw: true })
    const rows: RawImportRow[] = []
    for (const record of records) {
        const row: RawImportRow = {}
        let hasValue = false
        for (const [header, value] of Object.entries(record)) {
            const key = normalizeHeader(header)
            if (!key) continue
            const cell = normalizeCell(value)
            if (cell !== null) hasValue = true
            row[key] = cell
        }
        if (hasValue) rows.push(row)
    }
    return rows
}

/** Lê o arquivo enviado e recusa planilhas acima de {@link MAX_IMPORT_ROWS} linhas. */
export async function parseSpreadsheetFile(file: File): Promise<RawImportRow[]> {
    const buffer = await file.arrayBuffer()
    const workbook = XLSX.read(buffer, { type: "array", cellDates: true })
    const rows = sheetToRows(workbook)
    if (rows.length > MAX_IMPORT_ROWS) throw new SpreadsheetLimitError(rows.length)
    return rows
}

export interface TemplateColumn {
    header: string
    example?: string | number
    width?: number
}

/**
 * Gera o modelo `.xlsx` (cabeçalhos + uma linha de exemplo; várias abas iguais com uma lista de
 * nomes) — usado pelas rotas `template`. `notes` vira uma aba "Instruções" no fim (a leitura usa só
 * a primeira aba).
 */
export function buildTemplateWorkbook(columns: readonly TemplateColumn[], sheetName: string | readonly string[] = "Modelo", notes: readonly string[] = []): Uint8Array {
    const header = columns.map((column) => column.header)
    const example = columns.map((column) => column.example ?? "")
    const workbook = XLSX.utils.book_new()
    for (const name of typeof sheetName === "string" ? [sheetName] : sheetName) {
        const sheet = XLSX.utils.aoa_to_sheet([header, example])
        sheet["!cols"] = columns.map((column) => ({ wch: column.width ?? Math.max(14, column.header.length + 2) }))
        XLSX.utils.book_append_sheet(workbook, sheet, name)
    }
    if (notes.length) {
        const sheet = XLSX.utils.aoa_to_sheet(notes.map((note) => [note]))
        sheet["!cols"] = [{ wch: 100 }]
        XLSX.utils.book_append_sheet(workbook, sheet, "Instruções")
    }
    // `type: "array"` devolve um ArrayBuffer (não Uint8Array): sem embrulhar, a resposta do modelo quebrava.
    return new Uint8Array(XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer)
}

export function downloadSpreadsheet(buffer: ArrayBuffer | Uint8Array, filename: string) {
    const normalizedBuffer = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
    const arrayBuffer = normalizedBuffer.buffer.slice(
        normalizedBuffer.byteOffset,
        normalizedBuffer.byteOffset + normalizedBuffer.byteLength,
    ) as ArrayBuffer
    const blob = new Blob([arrayBuffer], { type: XLSX_MIME })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = filename
    link.click()
    window.URL.revokeObjectURL(url)
}

const EXCEL_EPOCH_UTC_MS = Date.UTC(1899, 11, 30)

/**
 * Data de célula: `dd/mm/aaaa`, ISO (`aaaa-mm-dd`, inclusive o ISO gerado por `cellDates`) ou
 * número serial do Excel. Datas sem hora são interpretadas ao meio-dia UTC (sem virar o dia no
 * fuso de Brasília). Inválida → `null`.
 */
export function parseSheetDate(value: string | number | boolean | null | undefined): Date | null {
    if (value === null || value === undefined || typeof value === "boolean") return null
    if (typeof value === "number") {
        if (!Number.isFinite(value) || value <= 0) return null
        return new Date(EXCEL_EPOCH_UTC_MS + Math.floor(value) * 86_400_000 + 12 * 3_600_000)
    }
    const raw = value.trim()
    const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw)
    if (br) {
        const [, day, month, year] = br.map(Number) as [number, number, number, number]
        const date = new Date(Date.UTC(year, month - 1, day, 12))
        return date.getUTCDate() === day && date.getUTCMonth() === month - 1 ? date : null
    }
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw)
    if (iso) {
        const [, year, month, day] = iso.map(Number) as [number, number, number, number]
        const date = new Date(Date.UTC(year, month - 1, day, 12))
        return date.getUTCDate() === day ? date : null
    }
    return null
}

/** Número de célula aceitando `1.234,56`, `1234.56` e `R$ 10,00`. Inválido → `null`. */
export function parseSheetNumber(value: string | number | boolean | null | undefined): number | null {
    if (typeof value === "number") return Number.isFinite(value) ? value : null
    if (typeof value !== "string") return null
    let raw = value.replace(/[^\d,.-]/g, "")
    if (!raw) return null
    if (raw.includes(",")) raw = raw.replace(/\./g, "").replace(",", ".")
    const parsed = Number(raw)
    return Number.isFinite(parsed) ? parsed : null
}

/** Lê uma célula como texto aparado (`null`/vazio → ""). */
export function cellText(row: RawImportRow, key: string): string {
    const value = row[key]
    if (value === null || value === undefined) return ""
    return String(value).trim()
}
