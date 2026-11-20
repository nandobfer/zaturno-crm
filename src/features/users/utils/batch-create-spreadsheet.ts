import * as XLSX from "xlsx"
import { buildTemplateWorkbook, downloadSpreadsheet, normalizeText } from "@/features/spreadsheet-import/utils/spreadsheet"
import { BATCH_CREATE_LIMIT } from "../schemas"

/**
 * Planilha do cadastro em lote: é só um jeito de PREENCHER o campo "Pessoas" — cada linha vira
 * `nome<TAB>email<TAB>celular`, o mesmo que colar três colunas do Excel. Nada é gravado aqui: a revisão no
 * servidor, a confirmação e a auditoria seguem iguais. Por isso não tem permissão própria
 * (vale a `users.invite_batch` da tela).
 */

/** Teto de linhas lidas de uma vez (a revisão ainda limita a 200 e-mails válidos e únicos). */
export const MAX_SHEET_LINES = 1000

export class BatchSheetError extends Error {}

const cellText = (value: unknown) => (value === null || value === undefined ? "" : String(value).replace(/[\t\r\n]+/g, " ").trim())
const isNameHeader = (cell: string) => normalizeText(cell).startsWith("nome")
const isEmailHeader = (cell: string) => /^e-?mail/.test(normalizeText(cell))
const isPhoneHeader = (cell: string) => /^(telefone|celular|fone|whatsapp)/.test(normalizeText(cell))

/**
 * Linhas da planilha → linhas do campo "Pessoas". Com cabeçalho (`Nome`, `E-mail` e `Telefone`, em
 * qualquer ordem e posição), usa só essas colunas; sem cabeçalho, junta as células da linha, como
 * colar do Excel (a revisão acha o e-mail pela célula com "@" e o celular pelos dígitos).
 */
export function sheetRowsToBatchLines(rows: readonly (readonly unknown[])[]): string[] {
    const cells = rows.map((row) => row.map(cellText))
    const first = cells[0] ?? []
    const nameCol = first.findIndex(isNameHeader)
    const emailCol = first.findIndex(isEmailHeader)
    const phoneCol = first.findIndex(isPhoneHeader)
    const hasHeader = !first.some((cell) => cell.includes("@")) && (nameCol >= 0 || emailCol >= 0 || phoneCol >= 0)
    const body = hasHeader ? cells.slice(1) : cells
    const known = [nameCol, emailCol, phoneCol].filter((col) => col >= 0)
    return body
        .map((row) => (hasHeader && nameCol >= 0 && emailCol >= 0 ? known.map((col) => row[col] ?? "") : row))
        .map((row) => row.filter(Boolean).join("\t"))
        .filter(Boolean)
}

/** Lê a primeira aba do arquivo (.xlsx, .xls ou .csv) no navegador. */
export async function readBatchSpreadsheet(file: File): Promise<string[]> {
    let rows: unknown[][]
    try {
        const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" })
        const sheet = workbook.Sheets[workbook.SheetNames[0] ?? ""]
        rows = sheet ? XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: false, blankrows: false }) : []
    } catch {
        throw new BatchSheetError("Não foi possível ler a planilha. Use um arquivo .xlsx, .xls ou .csv.")
    }
    const lines = sheetRowsToBatchLines(rows)
    if (lines.length === 0) throw new BatchSheetError("A planilha não tem nenhuma pessoa. Use três colunas: Nome, E-mail e Telefone.")
    if (lines.length > MAX_SHEET_LINES) {
        throw new BatchSheetError(`A planilha tem ${lines.length.toLocaleString("pt-BR")} linhas. O cadastro em lote aceita até ${BATCH_CREATE_LIMIT} pessoas por envio: divida o arquivo.`)
    }
    return lines
}

export function downloadBatchTemplate() {
    const bytes = buildTemplateWorkbook(
        [
            { header: "Nome", example: "Ana Souza", width: 30 },
            { header: "E-mail", example: "ana.souza@empresa.com.br", width: 38 },
            { header: "Telefone", example: "(44) 99999-0000", width: 20 },
        ],
        "Pessoas",
        [
            "Uma pessoa por linha: Nome na coluna A, E-mail na coluna B e o celular com DDD na coluna C (troque a linha de exemplo).",
            "O celular é obrigatório: ele serve para o WhatsApp. Cada pessoa precisa de um celular diferente.",
            `Até ${BATCH_CREATE_LIMIT} pessoas por envio. Os perfis e as empresas são escolhidos na tela, os mesmos para todos.`,
            "As linhas entram no campo \"Pessoas\" e passam pela revisão antes de qualquer cadastro.",
        ],
    )
    downloadSpreadsheet(bytes, "modelo-cadastro-em-lote.xlsx")
}
