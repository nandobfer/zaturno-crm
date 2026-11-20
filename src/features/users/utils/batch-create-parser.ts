import { celularSchema, userInputSchema } from "../schemas"

export { BATCH_CREATE_LIMIT } from "../schemas"

/**
 * Leitura da lista do cadastro em lote (módulo PURO: servidor, tela e testes).
 *
 * Uma pessoa por linha, com nome, e-mail e celular, em qualquer destes formatos:
 * - `Nome <email> celular` (Outlook);
 * - `Nome<TAB>email<TAB>celular` — três colunas copiadas do Excel;
 * - `Nome; email; celular` ou `Nome, email, celular` (as colunas podem vir em outra ordem);
 * - `Nome email celular` (separados por espaço).
 *
 * O e-mail é a célula com "@", o celular é a célula só com dígitos e pontuação de telefone, e o
 * resto é o nome. Nome, e-mail e celular passam pelos validadores do cadastro individual.
 */

/** `cadastrar` = usuário novo. */
export type BatchCreateStatus = "cadastrar" | "cadastrado" | "invalido" | "repetido"

export interface ParsedBatchLine {
    /** Número da linha no texto colado (1 = primeira). */
    linha: number
    original: string
    nome: string
    email: string
    /** Como veio na linha; depois da validação, E.164 só com dígitos. */
    telefone: string
}

export interface BatchCreateRow extends ParsedBatchLine {
    situacao: BatchCreateStatus
    /** Por que a linha fica de fora (inválido, repetido, já cadastrado). */
    motivo: string | null
}

const SEPARATORS = ["\t", ";", ","] as const
const OUTLOOK = /^(.*?)<\s*([^<>]+?)\s*>[\s,;]*(.*?)[\s,;]*$/
const PHONE_CELL = /^[+\d\s().-]+$/
const PHONE_IN_TEXT = /\+?\(?\d[\d\s().-]{6,}\d/

const clean = (value: string) =>
    value
        .trim()
        .replace(/^["'“”]+|["'“”]+$/g, "")
        .replace(/\s+/g, " ")
        .trim()

const isPhoneCell = (cell: string) => PHONE_CELL.test(clean(cell)) && cell.replace(/\D/g, "").length >= 8
const lastIndex = (cells: readonly string[], test: (cell: string, index: number) => boolean) =>
    cells.reduce((found, cell, index) => (test(cell, index) ? index : found), -1)

export function parseBatchLine(original: string): { nome: string; email: string; telefone: string } {
    const outlook = OUTLOOK.exec(original)
    if (outlook) return { nome: clean(outlook[1] ?? ""), email: clean(outlook[2] ?? "").toLowerCase(), telefone: clean(outlook[3] ?? "") }

    const separator = SEPARATORS.find((sep) => original.includes(sep))
    if (separator) {
        const cells = original.split(separator)
        // A última célula com "@" é o e-mail; a última só com dígitos, o celular; o resto (em ordem) é o nome — "Silva, João, joao@x.com" vira "Silva, João".
        const at = lastIndex(cells, (cell) => cell.includes("@"))
        const phoneAt = lastIndex(cells, (cell, index) => index !== at && isPhoneCell(cell))
        const nome = cells
            .filter((_, index) => index !== at && index !== phoneAt)
            .map(clean)
            .filter(Boolean)
            .join(separator === "," ? ", " : " ")
        return { nome, email: at >= 0 ? clean(cells[at] ?? "").toLowerCase() : "", telefone: phoneAt >= 0 ? clean(cells[phoneAt] ?? "") : "" }
    }

    // Separados por espaço: o celular formatado também tem espaço, então ele sai do texto pelo padrão de telefone.
    const words = original.trim().split(/\s+/)
    const at = lastIndex(words, (word) => word.includes("@"))
    const rest = words.filter((_, index) => index !== at).join(" ")
    const telefone = PHONE_IN_TEXT.exec(rest)?.[0] ?? ""
    return { nome: clean(telefone ? rest.replace(telefone, " ") : rest), email: at >= 0 ? clean(words[at] ?? "").toLowerCase() : "", telefone: clean(telefone) }
}

export function parseBatchList(texto: string): ParsedBatchLine[] {
    return texto.split(/\r?\n/).flatMap((original, index) =>
        original.trim() ? [{ linha: index + 1, original: original.trim(), ...parseBatchLine(original) }] : [],
    )
}

/** Tira a linha N (1 = primeira) do texto colado — a mesma numeração de `parseBatchList`. */
export function removeLine(texto: string, linha: number): string {
    return texto
        .split(/\r?\n/)
        .filter((_, index) => index !== linha - 1)
        .join("\n")
}

/**
 * A revisão sem a linha N, na hora (antes da nova revisão do servidor chegar): as linhas abaixo
 * sobem um número, como no texto depois do `removeLine`.
 */
export function removeReviewLine(rows: readonly BatchCreateRow[], linha: number): BatchCreateRow[] {
    return rows.filter((row) => row.linha !== linha).map((row) => (row.linha > linha ? { ...row, linha: row.linha - 1 } : row))
}

const nomeSchema = userInputSchema.shape.nome
const emailSchema = userInputSchema.shape.email

/**
 * Classificação que não depende do banco: inválido (nome, e-mail ou celular) e repetido (e-mail ou
 * celular de uma linha anterior). As demais linhas saem como `cadastrar` — o serviço refina para
 * `cadastrado` quando o e-mail já está no CRM.
 */
export function validateBatchLines(lines: readonly ParsedBatchLine[]): BatchCreateRow[] {
    const firstEmail = new Map<string, number>()
    const firstPhone = new Map<string, number>()
    return lines.map((line) => {
        if (!line.email) return { ...line, situacao: "invalido", motivo: "Linha sem e-mail" }
        const email = emailSchema.safeParse(line.email)
        if (!email.success) return { ...line, situacao: "invalido", motivo: email.error.issues[0]?.message ?? "E-mail inválido" }
        const nome = nomeSchema.safeParse(line.nome)
        if (!nome.success) return { ...line, situacao: "invalido", motivo: `Nome: ${nome.error.issues[0]?.message ?? "inválido"}` }
        if (!line.telefone) return { ...line, situacao: "invalido", motivo: "Linha sem celular" }
        const telefone = celularSchema.safeParse(line.telefone)
        if (!telefone.success) return { ...line, situacao: "invalido", motivo: "Celular inválido" }
        const row = { ...line, nome: nome.data, email: email.data, telefone: telefone.data }
        const sameEmail = firstEmail.get(row.email)
        if (sameEmail !== undefined) return { ...row, situacao: "repetido", motivo: `Repetido (linha ${sameEmail})` }
        const samePhone = firstPhone.get(row.telefone)
        if (samePhone !== undefined) return { ...row, situacao: "repetido", motivo: `Celular repetido na lista (linha ${samePhone})` }
        firstEmail.set(row.email, row.linha)
        firstPhone.set(row.telefone, row.linha)
        return { ...row, situacao: "cadastrar", motivo: null }
    })
}

export function countByStatus(rows: readonly BatchCreateRow[]): Record<BatchCreateStatus, number> {
    const count: Record<BatchCreateStatus, number> = { cadastrar: 0, cadastrado: 0, invalido: 0, repetido: 0 }
    for (const row of rows) count[row.situacao] += 1
    return count
}
