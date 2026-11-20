import { LEARNED_ITEMS } from "../constants"

/** Campo da aula que falta para publicar (usado para destacar o campo na tela). */
export type LessonPublishField = "video" | "titulo" | "descricao" | "aprendizados"

export interface LessonPublishInput {
    titulo?: string | null
    descricao?: string | null
    aprendizados?: ReadonlyArray<{ titulo?: string | null; detalhe?: string | null }> | null
    hasVideo: boolean
}

export const PUBLISH_PENDING_MESSAGES: Record<LessonPublishField, string> = {
    video: "Envie o vídeo da aula.",
    titulo: "Informe o título.",
    descricao: "Informe a descrição.",
    aprendizados: "Preencha os três itens de \"O que você vai aprender\".",
}

export interface LessonPublishPendency {
    field: LessonPublishField
    message: string
}

/** O que falta para publicar a aula, na ordem em que a lista é mostrada. */
export function lessonPublishPending(input: LessonPublishInput): LessonPublishPendency[] {
    const pending: LessonPublishField[] = []
    if (!input.hasVideo) pending.push("video")
    if (!input.titulo?.trim()) pending.push("titulo")
    if (!input.descricao?.trim()) pending.push("descricao")
    const items = input.aprendizados ?? []
    const complete = items.length >= LEARNED_ITEMS && items.slice(0, LEARNED_ITEMS).every((item) => item.titulo?.trim() && item.detalhe?.trim())
    if (!complete) pending.push("aprendizados")
    return pending.map((field) => ({ field, message: PUBLISH_PENDING_MESSAGES[field] }))
}
