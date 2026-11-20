/** Capítulos de uma aula: início em mm:ss, ordem por tempo e as regras de validação. Módulo PURO. */

export interface ChapterDraft {
    titulo: string
    /** Texto digitado no formato mm:ss. */
    inicio: string
}

export interface ChapterRow {
    titulo: string
    inicioSegundos: number
}

export interface ChapterErrors {
    titulo?: string
    inicio?: string
}

const MMSS = /^(\d{1,3}):([0-5]\d)$/

/** `mm:ss` → segundos, ou `null` quando o texto não segue o formato. */
export function parseMmss(text: string): number | null {
    const match = MMSS.exec(text.trim())
    if (!match) return null
    return Number(match[1]) * 60 + Number(match[2])
}

export function formatMmss(totalSeconds: number): string {
    const safe = Math.max(0, Math.floor(totalSeconds))
    const minutes = Math.floor(safe / 60)
    const seconds = safe % 60
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
}

/**
 * Erros por capítulo (mesma posição do array). `durationSeconds` nulo = vídeo ainda desconhecido,
 * então "depois do fim do vídeo" não é avaliado.
 */
export function validateChapters(chapters: readonly ChapterDraft[], durationSeconds: number | null): Array<ChapterErrors | null> {
    const seen = new Map<number, number>()
    const parsed = chapters.map((chapter) => parseMmss(chapter.inicio))
    parsed.forEach((seconds, index) => {
        if (seconds !== null && !seen.has(seconds)) seen.set(seconds, index)
    })

    return chapters.map((chapter, index) => {
        const errors: ChapterErrors = {}
        if (!chapter.titulo.trim()) errors.titulo = "Informe o título do capítulo."
        const seconds = parsed[index]!
        if (seconds === null) errors.inicio = "Use mm:ss."
        else if (durationSeconds !== null && seconds > durationSeconds) errors.inicio = "O capítulo começa depois do fim do vídeo."
        else if (seen.get(seconds) !== index) errors.inicio = "Dois capítulos começam no mesmo momento."
        return errors.titulo || errors.inicio ? errors : null
    })
}

export const hasChapterErrors = (errors: ReadonlyArray<ChapterErrors | null>) => errors.some(Boolean)

/** Capítulos válidos em ordem de tempo, prontos para gravar. */
export function toChapterRows(chapters: readonly ChapterDraft[]): ChapterRow[] {
    return chapters
        .map((chapter) => ({ titulo: chapter.titulo.trim(), inicioSegundos: parseMmss(chapter.inicio) ?? 0 }))
        .sort((a, b) => a.inicioSegundos - b.inicioSegundos)
}

export function toChapterDrafts(rows: readonly ChapterRow[]): ChapterDraft[] {
    return [...rows].sort((a, b) => a.inicioSegundos - b.inicioSegundos).map((row) => ({ titulo: row.titulo, inicio: formatMmss(row.inicioSegundos) }))
}
