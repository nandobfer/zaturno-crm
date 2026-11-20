import type { LessonStateValue } from "../student-types"

/** Textos da área dos alunos (módulo PURO). */

export const STATE_LABEL: Record<LessonStateValue, string> = { nao_iniciada: "Não iniciada", em_andamento: "Em andamento", concluida: "Concluída" }
/** O cartão do curso diz "Concluído" (masculino). */
export const COURSE_STATE_LABEL: Record<LessonStateValue, string> = { nao_iniciada: "Não iniciada", em_andamento: "Em andamento", concluida: "Concluído" }

export const STATE_APPEARANCE = { nao_iniciada: "neutral", em_andamento: "information", concluida: "success" } as const

export function lessonCountLabel(count: number): string {
    return count === 1 ? "1 aula" : `${count} aulas`
}

/** "X de Y aulas concluídas". */
export function progressLabel(done: number, total: number): string {
    return `${done} de ${total} ${total === 1 ? "aula concluída" : "aulas concluídas"}`
}

/** "de 10 aulas" (singular com 1). */
export function ofLessonsLabel(total: number): string {
    return `de ${total} ${total === 1 ? "aula" : "aulas"}`
}

/** "de 3 cursos" (singular com 1). */
export function ofCoursesLabel(total: number): string {
    return `de ${total} ${total === 1 ? "curso" : "cursos"}`
}

/** "de 12 min". */
export function ofMinutesLabel(total: number): string {
    return `de ${total} min`
}

/** Linha de estat\u00edsticas do curso: `Categoria \u00b7 3 aulas \u00b7 4 min`, omitindo as partes ausentes (sem separador sobrando). */
export function courseStatsLine(categoriaNome: string, lessonsCount: number, durationLabel: string): string {
    return [categoriaNome.trim(), lessonCountLabel(lessonsCount), durationLabel].filter(Boolean).join(" \u00b7 ")
}
