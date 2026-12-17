import * as XLSX from "xlsx"
import type { ReportFormat } from "../constants"
import { isoDayBr } from "../utils/format"
import { ABOUT_SHEET_NAME, type SheetCell, type SheetTable, type SpreadsheetPlan } from "./sheet-model"

/**
 * XLSX do relatório (ZC-89), pelo SheetJS já adotado: números como número (moeda, percentual e quantidade com formato
 * de exibição), datas como data, cabeçalho na linha 1 com filtro automático e larguras pelo conteúdo. Sem estilos de
 * marca (fora do escopo). Gerado em memória, sem `fs`.
 */

export const XLSX_NUMBER_FORMATS: Partial<Record<ReportFormat, string>> = {
    moeda: '"R$" #,##0.00',
    percentual: "0.0%",
    quantidade: "#,##0",
    data: "dd/mm/yyyy",
}

/**
 * Quantidade com até 2 casas, pelo MESMO arredondamento do painel (`toLocaleString` com `maximumFractionDigits: 2`):
 * 3 → `#,##0`; 1,5 → `#,##0.0`; 1,25 e 1,005 (o painel mostra 1,01) → `#,##0.00`.
 */
/**
 * Valor da quantidade já arredondado como o painel (até 2 casas, arredondamento decimal do `toLocaleString`): 1,005 →
 * 1,01. Sem isso a fração binária de 1,005 fica abaixo de ,005 e o leitor da planilha mostraria 1,00.
 */
export const panelQuantity = (value: number): number => Number(value.toLocaleString("en-US", { maximumFractionDigits: 2, useGrouping: false }))

export function quantityFormat(value: number): string {
    const decimals = value.toLocaleString("en-US", { maximumFractionDigits: 2, useGrouping: false }).split(".")[1]?.length ?? 0
    return decimals === 0 ? "#,##0" : decimals === 1 ? "#,##0.0" : "#,##0.00"
}
const COLUMN_WIDTH = { min: 10, max: 60 }
const EXCEL_EPOCH = Date.UTC(1899, 11, 30)

/** Número de série do Excel para um dia (`AAAA-MM-DD`), sem fuso: o dia de Brasília é o dia da planilha. */
export function excelDateSerial(day: string): number {
    const [y, m, d] = day.split("-").map(Number)
    return (Date.UTC(y!, m! - 1, d!) - EXCEL_EPOCH) / 86_400_000
}

/** Cabeçalho da coluna: minutos ganham " (min)" (o valor é número de minutos). */
export const headerLabel = (column: { rotulo: string; formato: ReportFormat }) => (column.formato === "minutos" && !/\bmin\b/i.test(column.rotulo) ? `${column.rotulo} (min)` : column.rotulo)

/** Célula do SheetJS: vazia → `null` (sem célula, nunca zero). */
export function xlsxCell({ valor, formato, painel }: SheetCell): XLSX.CellObject | null {
    if (valor === null || valor === undefined || valor === "") return null
    if (formato === "data") {
        const day = isoDayBr(typeof valor === "number" ? new Date(valor) : valor)
        return day ? { t: "n", v: excelDateSerial(day), z: XLSX_NUMBER_FORMATS.data } : { t: "s", v: String(valor) }
    }
    if (typeof valor === "string") return { t: "s", v: valor }
    if (formato === "texto") return { t: "s", v: String(valor) }
    if (formato === "percentual") return { t: "n", v: valor / 100, z: XLSX_NUMBER_FORMATS.percentual }
    // Volumes podem ser fracionados (litros, metros): até 2 casas, como no painel; inteiros sem vírgula sobrando.
    // Indicador do painel: valor arredondado como lá; tabela: valor original (a soma bate com a linha Total).
    if (formato === "quantidade") return { t: "n", v: painel ? panelQuantity(valor) : valor, z: quantityFormat(valor) }
    const z = XLSX_NUMBER_FORMATS[formato]
    return z ? { t: "n", v: valor, z } : { t: "n", v: valor }
}

const displayLength = (cell: SheetCell) => (cell.valor === null ? 0 : cell.formato === "data" ? 10 : String(cell.valor).length + (cell.formato === "moeda" ? 4 : 0))

function writeRows(rows: Array<Array<XLSX.CellObject | null>>): XLSX.WorkSheet {
    const sheet: XLSX.WorkSheet = {}
    let cols = 1
    rows.forEach((row, r) => {
        cols = Math.max(cols, row.length)
        row.forEach((cell, c) => {
            if (cell) sheet[XLSX.utils.encode_cell({ r, c })] = cell
        })
    })
    sheet["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, rows.length - 1), c: cols - 1 } })
    return sheet
}

function dataSheet(table: SheetTable): XLSX.WorkSheet {
    const header = table.cabecalho.map((column) => headerLabel(column))
    const rows = [header.map((label): XLSX.CellObject => ({ t: "s", v: label })), ...table.linhas.map((row) => row.map(xlsxCell)), ...(table.total ? [table.total.map(xlsxCell)] : [])]
    const sheet = writeRows(rows)
    // Filtro no cabeçalho e nos dados (a linha de total fica fora).
    sheet["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, table.linhas.length), c: header.length - 1 } }) }
    sheet["!cols"] = header.map((label, c) => {
        const longest = table.linhas.reduce((max, row) => Math.max(max, row[c] ? displayLength(row[c]!) : 0), label.length)
        return { wch: Math.min(COLUMN_WIDTH.max, Math.max(COLUMN_WIDTH.min, longest + 2)) }
    })
    return sheet
}

function aboutSheet(rows: SpreadsheetPlan["sobre"]): XLSX.WorkSheet {
    const sheet = writeRows([[{ t: "s", v: "Campo" }, { t: "s", v: "Valor" }], ...rows.map(([campo, valor]): XLSX.CellObject[] => [{ t: "s", v: campo }, { t: "s", v: valor }])])
    sheet["!cols"] = [{ wch: 22 }, { wch: COLUMN_WIDTH.max }]
    return sheet
}

/** Gera o XLSX em memória: uma aba por seção e "Sobre o relatório" por último. */
export function renderXlsx(plan: SpreadsheetPlan): Buffer {
    const workbook = XLSX.utils.book_new()
    for (const table of plan.abas) XLSX.utils.book_append_sheet(workbook, dataSheet(table), table.nome)
    XLSX.utils.book_append_sheet(workbook, aboutSheet(plan.sobre), ABOUT_SHEET_NAME)
    return XLSX.write(workbook, { type: "buffer", bookType: "xlsx", compression: true }) as Buffer
}
