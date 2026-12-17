import { formatDayBr, isoDayBr } from "../utils/format"
import type { SheetCell, SheetTable } from "./sheet-model"
import { headerLabel } from "./render-xlsx"

/**
 * CSV do relatório (ZC-89) para o Excel em português (decisão D1 do plano v1, 17/12/2026): UTF-8 com BOM,
 * separador `;` (com `,` o Excel pt-BR junta tudo numa coluna, porque lá a vírgula é o decimal), decimal `,` sem
 * separador de milhar, datas `dd/mm/aaaa`, percentual `12,5%`, linhas em CRLF e aspas (RFC 4180) quando o conteúdo
 * exige. Uma tabela só e sem linha de total: são dados crus para abrir ou importar.
 */

export const CSV_SEPARATOR = ";"
const BOM = "\uFEFF"
const EOL = "\r\n"

/** Número com vírgula decimal, sem milhar e sem notação científica. */
export function csvNumber(value: number, decimals?: number): string {
    const text = decimals === undefined ? value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 10 }) : value.toFixed(decimals)
    return text.replace(".", ",")
}

/** Texto que o Excel leria como fórmula (`=`, `+`, `-`, `@`, tab, CR) ganha um `'` na frente. */
export const protectFormula = (text: string) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text)

/** Aspas quando há separador, aspas, quebra de linha ou espaço nas pontas (aspas internas dobradas). */
export function csvQuote(text: string): string {
    return /[;"\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function csvValue({ valor, formato }: SheetCell): string {
    if (valor === null || valor === undefined || valor === "") return ""
    if (formato === "data") {
        const day = isoDayBr(typeof valor === "number" ? new Date(valor) : valor)
        return day ? formatDayBr(day) : csvQuote(protectFormula(String(valor)))
    }
    if (typeof valor === "string" || formato === "texto") return csvQuote(protectFormula(String(valor)))
    if (formato === "moeda") return csvNumber(valor, 2)
    if (formato === "percentual") return `${csvNumber(valor)}%`
    return csvNumber(valor)
}

/** Cabeçalho: minutos com " (min)" e moeda com " (R$)" (o valor sai sem o símbolo, para a planilha somar). */
const csvHeader = (column: SheetTable["cabecalho"][number]) => {
    const label = headerLabel(column)
    return column.formato === "moeda" && !label.includes("R$") ? `${label} (R$)` : label
}

/** Gera o CSV (UTF-8 com BOM) de uma tabela. */
export function renderCsv(table: SheetTable): Buffer {
    const lines = [table.cabecalho.map((column) => csvQuote(protectFormula(csvHeader(column)))).join(CSV_SEPARATOR), ...table.linhas.map((row) => row.map(csvValue).join(CSV_SEPARATOR))]
    return Buffer.from(`${BOM}${lines.join(EOL)}${EOL}`, "utf8")
}
