import * as XLSX from "xlsx"
import { MAX_IMPORT_ROWS } from "@/features/spreadsheet-import/types"
import { normalizeHeader, SpreadsheetLimitError } from "@/features/spreadsheet-import/utils/spreadsheet"
import { PRICE_SKU_HEADERS } from "../price-import"
import type { PriceImportBody } from "../schemas"

/**
 * Lê a tabela de preços no navegador: todas as abas, cada uma com o cabeçalho localizado pela linha
 * que tem a coluna SKU ou CAI (na planilha da Ingá é a 4ª linha, a partir da coluna B). Manda só as
 * linhas abaixo dele, com o cabeçalho normalizado; o servidor decide UF, colunas e valores.
 */

type Cell = string | number | boolean | null
const HEADER_SEARCH_ROWS = 30

function cell(value: unknown): Cell {
    if (value === null || value === undefined) return null
    if (typeof value === "string") return value.trim().slice(0, 500) || null
    if (typeof value === "number" || typeof value === "boolean") return value
    if (value instanceof Date) return value.toISOString()
    return String(value).slice(0, 500)
}

export function readPriceSheets(workbook: XLSX.WorkBook): PriceImportBody["abas"] {
    return workbook.SheetNames.map((nome) => {
        const sheet = workbook.Sheets[nome]
        const ref = sheet?.["!ref"]
        if (!sheet || !ref) return { nome, colunas: {}, linhas: [] }
        const firstRow = XLSX.utils.decode_range(ref).s.r
        const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, raw: true, blankrows: true })
        const headerIndex = rows.slice(0, HEADER_SEARCH_ROWS).findIndex((row) => row.some((value) => typeof value === "string" && (PRICE_SKU_HEADERS as readonly string[]).includes(normalizeHeader(value))))
        if (headerIndex < 0) return { nome, colunas: {}, linhas: [] }

        const colunas: Record<string, string> = {}
        const keyByIndex = new Map<number, string>()
        rows[headerIndex]!.forEach((value, index) => {
            const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : ""
            const key = normalizeHeader(text)
            if (!key || key in colunas) return
            colunas[key] = text
            keyByIndex.set(index, key)
        })

        const linhas: PriceImportBody["abas"][number]["linhas"] = []
        rows.slice(headerIndex + 1).forEach((row, offset) => {
            const celulas: Record<string, Cell> = {}
            let filled = false
            for (const [index, key] of keyByIndex) {
                const value = cell(row[index])
                celulas[key] = value
                if (value !== null) filled = true
            }
            if (filled) linhas.push({ linha: firstRow + headerIndex + offset + 2, celulas })
        })
        return { nome, colunas, linhas }
    })
}

/** Lê o arquivo enviado; recusa planilhas acima de {@link MAX_IMPORT_ROWS} linhas somando as abas. */
export async function readPriceWorkbook(file: File): Promise<PriceImportBody["abas"]> {
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true })
    const abas = readPriceSheets(workbook)
    const total = abas.reduce((sum, aba) => sum + aba.linhas.length, 0)
    if (total > MAX_IMPORT_ROWS) throw new SpreadsheetLimitError(total)
    return abas
}
