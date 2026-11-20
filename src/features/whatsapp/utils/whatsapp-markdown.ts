/**
 * Formatação de texto do WhatsApp → árvore simples para renderizar (prévia de template e, no
 * futuro, balões do atendimento). Função pura, sem HTML: o componente decide as tags.
 *
 * Suportado (regras do app do WhatsApp):
 * - `*negrito*`, `_itálico_`, `~tachado~`, `` `código` `` e ```` ```monoespaçado``` ````;
 * - o marcador de abertura não pode vir colado a uma letra/número antes nem ter espaço depois;
 *   o de fechamento não pode ter espaço antes nem letra/número depois; não atravessa linhas
 *   (exceto ```` ``` ````, que pode ter várias linhas);
 * - linhas `> citação`, `* item` / `- item` e `1. item`.
 */

export type WaInline =
    | { type: "text"; text: string }
    | { type: "bold" | "italic" | "strike"; children: WaInline[] }
    | { type: "code" | "mono"; text: string }

export type WaBlock =
    | { type: "paragraph"; lines: WaInline[][] }
    | { type: "quote"; lines: WaInline[][] }
    | { type: "bullets"; items: WaInline[][] }
    | { type: "numbered"; start: number; items: WaInline[][] }
    | { type: "mono"; text: string }

const WRAPPERS: Record<string, "bold" | "italic" | "strike"> = { "*": "bold", _: "italic", "~": "strike" }
const WORD = /[\p{L}\p{N}]/u
const SPACE = /\s/

const isWord = (char: string | undefined) => char !== undefined && WORD.test(char)

function canOpen(text: string, index: number, marker: string): boolean {
    const next = text[index + 1]
    return !isWord(text[index - 1]) && next !== undefined && !SPACE.test(next) && next !== marker
}

function findClose(text: string, index: number, marker: string): number {
    for (let j = index + 2; j < text.length; j++) {
        const char = text[j]
        if (char === "\n") return -1
        if (char === marker && !SPACE.test(text[j - 1]!) && !isWord(text[j + 1])) return j
    }
    return -1
}

export function parseInline(text: string): WaInline[] {
    const out: WaInline[] = []
    let buffer = ""
    const flush = () => {
        if (buffer) out.push({ type: "text", text: buffer })
        buffer = ""
    }
    let i = 0
    while (i < text.length) {
        if (text.startsWith("```", i)) {
            const end = text.indexOf("```", i + 3)
            if (end > i + 3) {
                flush()
                out.push({ type: "mono", text: text.slice(i + 3, end) })
                i = end + 3
                continue
            }
        }
        const char = text[i]!
        if ((char in WRAPPERS || char === "`") && canOpen(text, i, char)) {
            const close = findClose(text, i, char)
            if (close !== -1) {
                flush()
                const inner = text.slice(i + 1, close)
                out.push(char === "`" ? { type: "code", text: inner } : { type: WRAPPERS[char]!, children: parseInline(inner) })
                i = close + 1
                continue
            }
        }
        buffer += char
        i++
    }
    flush()
    return out
}

const QUOTE = /^> ?(.*)$/
const BULLET = /^[*-] (.*)$/
const NUMBERED = /^(\d+)\. (.*)$/

function parseLines(text: string, blocks: WaBlock[]) {
    for (const line of text.split("\n")) {
        const last = blocks[blocks.length - 1]
        const quote = QUOTE.exec(line)
        const bullet = BULLET.exec(line)
        const numbered = NUMBERED.exec(line)
        if (quote) {
            if (last?.type === "quote") last.lines.push(parseInline(quote[1]!))
            else blocks.push({ type: "quote", lines: [parseInline(quote[1]!)] })
        } else if (bullet) {
            if (last?.type === "bullets") last.items.push(parseInline(bullet[1]!))
            else blocks.push({ type: "bullets", items: [parseInline(bullet[1]!)] })
        } else if (numbered) {
            if (last?.type === "numbered") last.items.push(parseInline(numbered[2]!))
            else blocks.push({ type: "numbered", start: Number(numbered[1]), items: [parseInline(numbered[2]!)] })
        } else if (last?.type === "paragraph") {
            last.lines.push(parseInline(line))
        } else {
            blocks.push({ type: "paragraph", lines: [parseInline(line)] })
        }
    }
}

/** Texto completo → blocos. ```` ``` ```` com quebra de linha vira bloco monoespaçado. */
export function parseWhatsAppText(text: string): WaBlock[] {
    const blocks: WaBlock[] = []
    const mono = /```([^`]*?\n[\s\S]*?)```/g
    let cursor = 0
    for (const match of text.matchAll(mono)) {
        const before = text.slice(cursor, match.index).replace(/\n$/, "")
        if (before) parseLines(before, blocks)
        blocks.push({ type: "mono", text: match[1]!.replace(/^\n/, "").replace(/\n$/, "") })
        cursor = match.index! + match[0].length
        if (text[cursor] === "\n") cursor++
    }
    const rest = text.slice(cursor)
    if (rest || blocks.length === 0) parseLines(rest, blocks)
    return blocks
}

/**
 * Texto sem os marcadores (ex.: prévia da última mensagem, contagem visível, leitores de tela).
 * O texto inteiro passa pelo `parseInline`: os marcadores de linha param na quebra, e ```` ``` ````
 * pode atravessar linhas. Símbolos que não formam formatação (ex.: `5 * 2`) ficam como estão.
 */
export function stripWhatsAppFormatting(text: string): string {
    const plain = (nodes: WaInline[]): string =>
        nodes.map((node) => ("children" in node ? plain(node.children) : node.text)).join("")
    return plain(parseInline(text))
}
