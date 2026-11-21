/**
 * Uso "Resumo" (módulo PURO): normalização de texto, corte em palavra e o resumo de reserva quando a
 * IA não está disponível. Copiado de "Resumos de tarefas" do my-tasks.
 */

/** Normaliza espaços sem perder as quebras de parágrafo. */
export function normalizeText(text: string): string {
    return text
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((line) => line.replace(/[ \t]+/g, " ").trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
}

/** Corta em limite de palavra, com reticências (ex.: nunca "integraç…"). */
export function truncateAtWord(text: string, maxLength: number): string {
    const collapsed = text.replace(/\s+/g, " ").trim()
    if (collapsed.length <= maxLength) return collapsed
    const slice = collapsed.slice(0, maxLength - 1)
    const lastSpace = slice.lastIndexOf(" ")
    return `${(lastSpace > maxLength / 2 ? slice.slice(0, lastSpace) : slice).trimEnd()}…`
}

/** Resumo de reserva: a primeira frase do texto, cortada no tamanho. */
export function fallbackSummary(text: string, maxLength: number): string {
    const first = normalizeText(text).split(/(?<=[.!?])\s|\n/)[0] ?? text
    return truncateAtWord(first.replace(/[.!?;:,]+$/, ""), maxLength)
}
