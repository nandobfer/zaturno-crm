import { normalizeSearch } from "@/features/clients/utils/search"
import { singular } from "../utils/catalog-search"
import { KNOWLEDGE_CHUNK_CHARS, KNOWLEDGE_EXTENSIONS, KNOWLEDGE_MAX_FILE_BYTES, KNOWLEDGE_MESSAGES, KNOWLEDGE_SHEET_ROWS_PER_CHUNK, type KnowledgeFormat, type KnowledgeReadingState, type KnowledgeStatus } from "./constants"

/** Regras puras da base de conhecimento (status, nomes, trechos e impressão digital). */

/** Sem acento, caixa e espaços repetidos: compara nomes, famílias, modelos e valores. */
export const normalizeKnowledgeText = normalizeSearch

export function extensionOf(fileName: string): string {
    const match = /\.([a-z0-9]+)$/i.exec(fileName.trim())
    return match ? match[1]!.toLowerCase() : ""
}

/** Formato e tipo de arquivo pela extensão; `null` = formato não aceito. */
export function knowledgeFileType(fileName: string): { formato: KnowledgeFormat; mimeType: string } | null {
    return KNOWLEDGE_EXTENSIONS[extensionOf(fileName)] ?? null
}

/** Arquivo escolhido pode ir? (tela; a API repete com as mesmas mensagens). */
export function fileProblem(file: { name: string; size: number }): string | null {
    if (!knowledgeFileType(file.name)) return KNOWLEDGE_MESSAGES.badFormat
    if (file.size > KNOWLEDGE_MAX_FILE_BYTES) return KNOWLEDGE_MESSAGES.tooLarge
    if (file.size === 0) return KNOWLEDGE_MESSAGES.emptyFile
    return null
}

/** Status da tela: o andamento da leitura vem antes do liga/desliga. */
export function knowledgeStatusOf(doc: { ativo: boolean; leitura: { estado: KnowledgeReadingState } }): KnowledgeStatus {
    if (doc.leitura.estado === "erro") return "erro"
    if (doc.leitura.estado !== "pronta") return "processando"
    return doc.ativo ? "ativo" : "inativo"
}

/** O agente só consulta documento ativo e lido. */
export function isConsultable(doc: { ativo: boolean; leitura: { estado: KnowledgeReadingState } }): boolean {
    return knowledgeStatusOf(doc) === "ativo"
}


/** Divide um texto em trechos de até `max` caracteres, respeitando parágrafos (e linhas, se preciso). */
export function splitText(text: string, max = KNOWLEDGE_CHUNK_CHARS): string[] {
    const pieces: string[] = []
    let current = ""
    const push = () => {
        if (current.trim()) pieces.push(current.trim())
        current = ""
    }
    for (const paragraph of text.split(/\n{2,}/)) {
        const units = paragraph.length > max ? hardSplit(paragraph, max) : [paragraph]
        for (const unit of units) {
            if (current && current.length + unit.length + 2 > max) push()
            current = current ? `${current}\n\n${unit}` : unit
        }
    }
    push()
    return pieces
}

function hardSplit(paragraph: string, max: number): string[] {
    const out: string[] = []
    let current = ""
    for (const line of paragraph.split("\n")) {
        for (let index = 0; index < line.length; index += max) {
            const part = line.slice(index, index + max)
            if (current && current.length + part.length + 1 > max) {
                out.push(current)
                current = ""
            }
            current = current ? `${current}\n${part}` : part
        }
    }
    if (current) out.push(current)
    return out
}

export interface TextChunk {
    origem: string
    texto: string
}

/** Marcador de página pedido ao modelo na transcrição do PDF. */
export const PAGE_MARKER_TEXT = (page: number) => `<<<PÁGINA ${page}>>>`
const PAGE_MARKER = /^[ \t]*<<<[ \t]*P[ÁA]GINA[ \t]+(\d+)[ \t]*>>>[ \t]*$/gim

/**
 * Markdown de um lote de páginas do PDF (com os marcadores `<<<PÁGINA n>>>` pedidos ao modelo) →
 * trechos com a página de origem. Sem marcador, o lote inteiro fica com a primeira página do lote.
 */
export function pageChunks(markdown: string, firstPage: number, max = KNOWLEDGE_CHUNK_CHARS): TextChunk[] {
    const parts = markdown.split(PAGE_MARKER)
    const pages: Array<{ page: number; text: string }> = []
    if (parts[0]?.trim()) pages.push({ page: firstPage, text: parts[0] })
    for (let index = 1; index < parts.length; index += 2) pages.push({ page: Number(parts[index]), text: parts[index + 1] ?? "" })
    return pages.flatMap(({ page, text }) => splitText(text, max).map((texto) => ({ origem: `Página ${page}`, texto })))
}

/** Texto corrido (Word, .txt) → trechos numerados. */
export function textChunks(text: string, max = KNOWLEDGE_CHUNK_CHARS): TextChunk[] {
    return splitText(text, max).map((texto, index) => ({ origem: `Trecho ${index + 1}`, texto }))
}

/**
 * Linhas de planilha → trechos de até N linhas, cada linha como "Cabeçalho: valor | …" (a linha
 * sozinha já é legível na busca). Linhas vazias saem; a primeira linha de cada aba é o cabeçalho.
 */
export function sheetChunks(sheets: Array<{ nome: string; linhas: string[][] }>, perChunk = KNOWLEDGE_SHEET_ROWS_PER_CHUNK): TextChunk[] {
    const chunks: TextChunk[] = []
    for (const sheet of sheets) {
        const [header = [], ...rows] = sheet.linhas
        const filled = rows.map((row, index) => ({ row, line: index + 2 })).filter(({ row }) => row.some((cell) => cell.trim() !== ""))
        for (let index = 0; index < filled.length; index += perChunk) {
            const group = filled.slice(index, index + perChunk)
            const texto = group
                .map(({ row }) =>
                    row
                        .map((cell, col) => (cell.trim() ? `${header[col]?.trim() || `Coluna ${col + 1}`}: ${cell.trim()}` : ""))
                        .filter(Boolean)
                        .join(" | "),
                )
                .join("\n")
            const prefix = sheets.length > 1 ? `${sheet.nome} · ` : ""
            chunks.push({ origem: `${prefix}Linhas ${group[0]!.line}–${group[group.length - 1]!.line}`, texto })
        }
    }
    return chunks
}

/** Linhas de dados (sem o cabeçalho) de todas as abas: o limite de 5.000 linhas. */
export function sheetDataRows(sheets: Array<{ linhas: string[][] }>): number {
    return sheets.reduce((total, sheet) => total + sheet.linhas.slice(1).filter((row) => row.some((cell) => cell.trim() !== "")).length, 0)
}

/** Lotes de páginas do PDF: [primeira, última] (1-based, inclusivo). */
export function pageBatches(pages: number, size: number): Array<[number, number]> {
    const batches: Array<[number, number]> = []
    for (let first = 1; first <= pages; first += size) batches.push([first, Math.min(pages, first + size - 1)])
    return batches
}

const nameTokens = (value: string) => normalizeSearch(value).split(/[^a-z0-9/]+/).filter(Boolean).map(singular)
const tokenMatches = (wanted: string, have: string) => wanted === have || (wanted.length >= 3 && have.startsWith(wanted))

/**
 * Produtos do catálogo de um modelo citado no documento ("X Multi Z" → todas as medidas do modelo):
 * TODAS as palavras do modelo precisam aparecer no nome (ou no SKU) do produto. Preciso de
 * propósito — quem revisa confere produto por produto, mas casamento solto encheria a revisão.
 */
export function matchModelProducts<T extends { nome: string; sku?: string | null }>(modelo: string, products: readonly T[]): T[] {
    // Todas as palavras contam, inclusive as de uma letra ("X Multi D" ≠ "X Multi Z").
    const tokens = [...new Set(nameTokens(modelo))]
    if (tokens.length === 0) return []
    return products.filter((product) => {
        const have = [...nameTokens(product.nome), ...nameTokens(product.sku ?? "")]
        return tokens.every((token) => have.some((word) => tokenMatches(token, word)))
    })
}

/** Campo do produto sem valor (a IA só sugere onde está vazio; o aceite confere de novo). */
export function isEmptyFieldValue(value: unknown): boolean {
    return value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0)
}

/** Janelas de texto para a extração das sugestões (trechos inteiros, até `max` caracteres). */
export function analysisWindows<T extends { texto: string }>(chunks: readonly T[], max: number): T[][] {
    const windows: T[][] = []
    let current: T[] = []
    let size = 0
    for (const chunk of chunks) {
        if (current.length && size + chunk.texto.length > max) {
            windows.push(current)
            current = []
            size = 0
        }
        current.push(chunk)
        size += chunk.texto.length
    }
    if (current.length) windows.push(current)
    return windows
}
