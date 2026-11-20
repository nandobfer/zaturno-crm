import { z } from "zod"
import { CHAPTER_TITLE_MAX, LEARNED_DETAIL_MAX, LEARNED_ITEMS, LEARNED_TITLE_MAX, LESSON_DESCRIPTION_MAX, LESSON_TITLE_MAX } from "../constants"
import type { LessonContentInput } from "./learning.schema"
import { toChapterDrafts, toChapterRows, validateChapters, type ChapterDraft } from "../utils/chapters"
import type { LessonDto } from "../types"

/** Formulário do painel da aula: capítulos com o início em texto mm:ss (convertido para segundos ao gravar). */
export interface LessonFormValues {
    titulo: string
    descricao: string
    aprendizados: Array<{ titulo: string; detalhe: string }>
    telas: string[]
    capitulos: ChapterDraft[]
}

/** Schema do formulário. Capítulos validam contra a duração do vídeo (`null` = sem vídeo ainda). */
export function makeLessonFormSchema(durationSeconds: number | null) {
    return z
        .object({
            titulo: z.string().trim().max(LESSON_TITLE_MAX, `Use até ${LESSON_TITLE_MAX} caracteres.`),
            descricao: z.string().trim().max(LESSON_DESCRIPTION_MAX, `Use até ${LESSON_DESCRIPTION_MAX} caracteres.`),
            aprendizados: z.array(
                z.object({
                    titulo: z.string().trim().max(LEARNED_TITLE_MAX, `Use até ${LEARNED_TITLE_MAX} caracteres.`),
                    detalhe: z.string().trim().max(LEARNED_DETAIL_MAX, `Use até ${LEARNED_DETAIL_MAX} caracteres.`),
                }),
            ),
            telas: z.array(z.string()),
            capitulos: z.array(z.object({ titulo: z.string().max(CHAPTER_TITLE_MAX, `Use até ${CHAPTER_TITLE_MAX} caracteres.`), inicio: z.string() })),
        })
        .superRefine((values, ctx) => {
            validateChapters(values.capitulos, durationSeconds).forEach((errors, index) => {
                if (errors?.titulo) ctx.addIssue({ code: "custom", message: errors.titulo, path: ["capitulos", index, "titulo"] })
                if (errors?.inicio) ctx.addIssue({ code: "custom", message: errors.inicio, path: ["capitulos", index, "inicio"] })
            })
        })
}

export const EMPTY_LESSON_FORM: LessonFormValues = {
    titulo: "",
    descricao: "",
    aprendizados: Array.from({ length: LEARNED_ITEMS }, () => ({ titulo: "", detalhe: "" })),
    telas: [],
    capitulos: [],
}

export function lessonToFormValues(lesson: LessonDto | null): LessonFormValues {
    if (!lesson) return EMPTY_LESSON_FORM
    return {
        titulo: lesson.titulo,
        descricao: lesson.descricao,
        aprendizados: Array.from({ length: LEARNED_ITEMS }, (_, i) => ({ titulo: lesson.aprendizados[i]?.titulo ?? "", detalhe: lesson.aprendizados[i]?.detalhe ?? "" })),
        telas: lesson.telas,
        capitulos: toChapterDrafts(lesson.capitulos),
    }
}

export function formValuesToContent(values: LessonFormValues): LessonContentInput {
    return {
        titulo: values.titulo.trim(),
        descricao: values.descricao.trim(),
        aprendizados: values.aprendizados.map((item) => ({ titulo: item.titulo.trim(), detalhe: item.detalhe.trim() })),
        telas: values.telas,
        capitulos: toChapterRows(values.capitulos),
    }
}
