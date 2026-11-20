/**
 * Edição de texto com os marcadores do WhatsApp para a barra de formatação dos campos. Funções
 * puras: recebem o texto e a seleção e devolvem o novo texto e a nova seleção.
 */

export interface TextEdit {
    value: string
    selectionStart: number
    selectionEnd: number
}

export type WrapMarker = "*" | "_" | "~" | "`" | "```"
export type LinePrefix = "quote" | "bullet" | "numbered"

const PREFIX_PATTERN: Record<LinePrefix, RegExp> = { quote: /^> /, bullet: /^[*-] /, numbered: /^\d+\. / }
const ANY_PREFIX = /^(> |[*-] |\d+\. )/

function wrapLine(line: string, marker: string): string {
    const lead = /^\s*/.exec(line)![0]
    const trail = /\s*$/.exec(line)![0]
    const inner = line.slice(lead.length, line.length - trail.length)
    return inner ? `${lead}${marker}${inner}${marker}${trail}` : line
}

/**
 * Liga/desliga um marcador na seleção. Sem seleção, insere o par e deixa o cursor no meio (ou tira
 * o par vazio em volta do cursor). Espaços nas pontas ficam fora dos marcadores (o WhatsApp não
 * formata `* texto *`). Seleção com várias linhas marca linha a linha, exceto ```` ``` ````.
 */
export function toggleWrap(value: string, start: number, end: number, marker: WrapMarker): TextEdit {
    const m = marker.length
    if (start === end) {
        if (value.slice(start - m, start) === marker && value.slice(end, end + m) === marker) {
            return { value: value.slice(0, start - m) + value.slice(end + m), selectionStart: start - m, selectionEnd: start - m }
        }
        return { value: value.slice(0, start) + marker + marker + value.slice(end), selectionStart: start + m, selectionEnd: start + m }
    }

    const selected = value.slice(start, end)
    const s = start + /^\s*/.exec(selected)![0].length
    const e = end - /\s*$/.exec(selected)![0].length
    if (s >= e) return toggleWrap(value, end, end, marker)
    const inner = value.slice(s, e)

    // Já marcado por fora da seleção → desmarca.
    if (value.slice(s - m, s) === marker && value.slice(e, e + m) === marker) {
        return { value: value.slice(0, s - m) + inner + value.slice(e + m), selectionStart: s - m, selectionEnd: e - m }
    }
    // Seleção inclui os marcadores → desmarca.
    if (inner.length > 2 * m && inner.startsWith(marker) && inner.endsWith(marker)) {
        const stripped = inner.slice(m, -m)
        return { value: value.slice(0, s) + stripped + value.slice(e), selectionStart: s, selectionEnd: s + stripped.length }
    }

    const wrapped = marker !== "```" && inner.includes("\n") ? inner.split("\n").map((line) => wrapLine(line, marker)).join("\n") : `${marker}${inner}${marker}`
    return { value: value.slice(0, s) + wrapped + value.slice(e), selectionStart: s, selectionEnd: s + wrapped.length }
}

/** Liga/desliga citação, lista com marcadores ou lista numerada nas linhas da seleção. */
export function toggleLinePrefix(value: string, start: number, end: number, kind: LinePrefix): TextEdit {
    const lineStart = value.lastIndexOf("\n", start - 1) + 1
    const effectiveEnd = end > start && value[end - 1] === "\n" ? end - 1 : end
    const nextBreak = value.indexOf("\n", effectiveEnd)
    const lineEnd = nextBreak === -1 ? value.length : nextBreak
    const lines = value.slice(lineStart, lineEnd).split("\n")
    const filled = lines.filter((line) => line.trim())
    const allHave = filled.length > 0 && filled.every((line) => PREFIX_PATTERN[kind].test(line))

    let counter = 0
    const next = lines.map((line) => {
        if (allHave) return line.replace(PREFIX_PATTERN[kind], "")
        if (!line.trim() && lines.length > 1) return line
        const bare = line.replace(ANY_PREFIX, "")
        counter++
        return kind === "quote" ? `> ${bare}` : kind === "bullet" ? `* ${bare}` : `${counter}. ${bare}`
    })
    const segment = next.join("\n")
    const newValue = value.slice(0, lineStart) + segment + value.slice(lineEnd)
    if (lines.length === 1 && start === end) {
        const caret = lineStart + segment.length
        return { value: newValue, selectionStart: caret, selectionEnd: caret }
    }
    return { value: newValue, selectionStart: lineStart, selectionEnd: lineStart + segment.length }
}

/** Insere (ou troca a seleção por) um texto e põe o cursor depois dele. */
export function insertText(value: string, start: number, end: number, text: string): TextEdit {
    const caret = start + text.length
    return { value: value.slice(0, start) + text + value.slice(end), selectionStart: caret, selectionEnd: caret }
}
