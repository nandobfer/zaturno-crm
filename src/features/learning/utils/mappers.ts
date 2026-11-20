import type { LessonContentInput } from "../schemas/learning.schema"
import { lessonPublishPending, type LessonPublishInput } from "./publish-requirements"
import { toChapterDrafts, validateChapters, hasChapterErrors } from "./chapters"

/** Pendências de publicação a partir do conteúdo gravado/enviado. */
export function pendingForContent(content: Omit<LessonPublishInput, "hasVideo">, hasVideo: boolean) {
    return lessonPublishPending({ titulo: content.titulo, descricao: content.descricao, aprendizados: content.aprendizados, hasVideo })
}

/** Mensagem do primeiro erro de capítulo (regra do servidor), ou `null`. */
export function firstChapterError(chapters: LessonContentInput["capitulos"], durationSeconds: number | null): string | null {
    const errors = validateChapters(toChapterDrafts(chapters), durationSeconds)
    if (!hasChapterErrors(errors)) return null
    const first = errors.find(Boolean)!
    return first.titulo ?? first.inicio ?? null
}
