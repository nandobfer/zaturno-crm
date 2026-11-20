import { KNOWLEDGE_MAX_PDF_PAGES, KNOWLEDGE_MAX_SHEET_ROWS, KNOWLEDGE_MAX_TEXT_CHARS, KNOWLEDGE_MESSAGES } from "./constants"
import { sheetChunks, sheetDataRows, textChunks, type TextChunk } from "./utils"

/**
 * Extração dos documentos (SOMENTE servidor). Word, texto e planilha viram trechos sem IA; o PDF só
 * é aberto para contar as páginas e montar os lotes que o modelo lê. As bibliotecas entram sob
 * demanda (são pesadas e só a leitura precisa delas).
 */

/** Erro de leitura com a mensagem pt-BR que vai para a linha do documento (não tenta de novo). */
export class KnowledgeReadError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "KnowledgeReadError"
    }
}

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf])
const stripBom = (text: string) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)

function assertTextSize(text: string): string {
    const clean = text.replace(/\r\n?/g, "\n").trim()
    if (!clean) throw new KnowledgeReadError(KNOWLEDGE_MESSAGES.emptyFile)
    if (clean.length > KNOWLEDGE_MAX_TEXT_CHARS) throw new KnowledgeReadError(KNOWLEDGE_MESSAGES.tooMuchText)
    return clean
}

export function extractTxt(buffer: Buffer): TextChunk[] {
    return textChunks(assertTextSize(stripBom(buffer.toString("utf8"))))
}

export async function extractDocx(buffer: Buffer): Promise<TextChunk[]> {
    const mammoth = await import("mammoth")
    let text: string
    try {
        text = (await mammoth.extractRawText({ buffer })).value
    } catch {
        throw new KnowledgeReadError(KNOWLEDGE_MESSAGES.readError)
    }
    return textChunks(assertTextSize(text))
}

/**
 * CSV em texto: UTF-8 quando é válido; senão Windows-1252 (o CSV salvo pelo Excel no Windows), para
 * "Aplicação" não virar "AplicaÃ§Ã£o".
 */
export function decodeCsv(buffer: Buffer): string {
    const utf8 = buffer.toString("utf8")
    return stripBom(utf8.includes("�") ? new TextDecoder("windows-1252").decode(buffer) : utf8)
}

export async function extractSheet(buffer: Buffer, options: { csv?: boolean } = {}): Promise<{ chunks: TextChunk[]; rows: number }> {
    const XLSX = await import("xlsx")
    let sheets: Array<{ nome: string; linhas: string[][] }>
    try {
        // CSV vai como UTF-8 com BOM: a SheetJS só lê os acentos certo com a marca (sem ela, assume latin1).
        const data = options.csv ? Buffer.concat([UTF8_BOM, Buffer.from(decodeCsv(buffer), "utf8")]) : buffer
        const book = XLSX.read(data, { type: "buffer", cellDates: false, dense: true })
        sheets = book.SheetNames.map((nome) => ({
            nome,
            linhas: (XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[nome]!, { header: 1, raw: false, defval: "", blankrows: false }) as unknown[][]).map((row) => row.map((cell) => String(cell ?? ""))),
        }))
    } catch {
        throw new KnowledgeReadError(KNOWLEDGE_MESSAGES.readError)
    }
    const rows = sheetDataRows(sheets)
    if (rows === 0) throw new KnowledgeReadError(KNOWLEDGE_MESSAGES.emptyFile)
    if (rows > KNOWLEDGE_MAX_SHEET_ROWS) throw new KnowledgeReadError(KNOWLEDGE_MESSAGES.tooManyRows(rows))
    return { chunks: sheetChunks(sheets), rows }
}

/** Páginas do PDF (protegido por senha ou corrompido = erro de leitura; acima de 200 = limite). */
export async function pdfPageCount(buffer: Buffer): Promise<number> {
    const { PDFDocument } = await import("pdf-lib")
    let pages: number
    try {
        pages = (await PDFDocument.load(buffer, { updateMetadata: false })).getPageCount()
    } catch {
        throw new KnowledgeReadError(KNOWLEDGE_MESSAGES.readError)
    }
    if (pages === 0) throw new KnowledgeReadError(KNOWLEDGE_MESSAGES.emptyFile)
    if (pages > KNOWLEDGE_MAX_PDF_PAGES) throw new KnowledgeReadError(KNOWLEDGE_MESSAGES.tooManyPages(pages))
    return pages
}

/** Um lote de páginas [primeira, última] (1-based) como um PDF novo, para o modelo ler. */
export async function pdfBatch(buffer: Buffer, first: number, last: number): Promise<Uint8Array> {
    const { PDFDocument } = await import("pdf-lib")
    const source = await PDFDocument.load(buffer, { updateMetadata: false })
    const target = await PDFDocument.create()
    const indexes = Array.from({ length: last - first + 1 }, (_, offset) => first - 1 + offset)
    for (const page of await target.copyPages(source, indexes)) target.addPage(page)
    return target.save()
}
