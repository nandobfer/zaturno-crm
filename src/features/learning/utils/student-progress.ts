import { AUTO_COMPLETE_RATIO, RESUME_MIN_SECONDS, RESUME_TAIL_SECONDS } from "../constants"
import type { LessonStateValue, StudentLessonRefDto, StudentStatsDto } from "../student-types"

/**
 * Regras de progresso da área dos alunos (módulo PURO: o servidor e o navegador usam o mesmo código).
 * Duração desconhecida ou zero: não há conclusão automática, retomada nem minutos assistidos.
 */

export interface ProgressLike {
    posicaoSegundos: number
    maisAdianteSegundos: number
    concluida: boolean
    concluidaEm?: string | null
    atualizadoEm?: string | null
}

export interface LessonLike {
    id: string
    duracaoSegundos: number
    progresso: ProgressLike | null
}

export interface LessonWithTitles extends LessonLike {
    cursoSlug: string
    cursoTitulo: string
    titulo: string
    capaUrl: string | null
}

export interface CourseLike<L extends LessonLike = LessonLike> {
    id: string
    boasVindas: boolean
    aulas: L[]
}

/** Situação da aula: sem registro ou sem parte assistida = não iniciada; `concluida = true` vence tudo. */
export function lessonState(progress: ProgressLike | null | undefined): LessonStateValue {
    if (!progress) return "nao_iniciada"
    if (progress.concluida) return "concluida"
    return progress.maisAdianteSegundos > 0 || progress.posicaoSegundos > 0 ? "em_andamento" : "nao_iniciada"
}

/** Segundos que contam como assistidos: aula concluída conta inteira; as demais, até o ponto mais adiante. */
export function lessonWatchedSeconds(lesson: LessonLike): number {
    const duration = lesson.duracaoSegundos
    if (!(duration > 0)) return 0
    if (lesson.progresso?.concluida) return duration
    return Math.min(Math.max(lesson.progresso?.maisAdianteSegundos ?? 0, 0), duration)
}

export function courseState(lessons: readonly LessonLike[]): LessonStateValue {
    if (lessons.length === 0) return "nao_iniciada"
    const states = lessons.map((lesson) => lessonState(lesson.progresso))
    if (states.every((state) => state === "concluida")) return "concluida"
    return states.some((state) => state !== "nao_iniciada") ? "em_andamento" : "nao_iniciada"
}

/** 100% só com todas as aulas concluídas; antes, o assistido sobre o total (para baixo, no máximo 99%). */
export function coursePercent(lessons: readonly LessonLike[]): number {
    if (lessons.length === 0) return 0
    if (courseState(lessons) === "concluida") return 100
    const total = lessons.reduce((sum, lesson) => sum + Math.max(lesson.duracaoSegundos, 0), 0)
    if (!(total > 0)) return 0
    const watched = lessons.reduce((sum, lesson) => sum + lessonWatchedSeconds(lesson), 0)
    return Math.min(99, Math.floor((watched / total) * 100))
}

export function completedCount(lessons: readonly LessonLike[]): number {
    return lessons.filter((lesson) => lesson.progresso?.concluida).length
}

export function totalDurationSeconds(lessons: readonly LessonLike[]): number {
    return lessons.reduce((sum, lesson) => sum + Math.max(lesson.duracaoSegundos, 0), 0)
}

/** Minutos inteiros (para baixo) assistidos nos cursos informados. */
export function watchedMinutes(courses: readonly CourseLike[]): number {
    const seconds = courses.reduce((sum, course) => sum + course.aulas.reduce((inner, lesson) => inner + lessonWatchedSeconds(lesson), 0), 0)
    return Math.floor(seconds / 60)
}

/** Percentual assistido da aula: concluída = 100; senão o ponto mais adiante sobre a duração, para baixo, no máximo 99. Duração 0 = 0. */
export function lessonWatchedPercent(lesson: LessonLike): number {
    const duration = lesson.duracaoSegundos
    if (!(duration > 0)) return 0
    if (lesson.progresso?.concluida) return 100
    return Math.min(99, Math.floor((lessonWatchedSeconds(lesson) / duration) * 100))
}

export function homeStats(courses: readonly CourseLike[]): StudentStatsDto {
    return {
        aulasConcluidas: courses.reduce((sum, course) => sum + completedCount(course.aulas), 0),
        cursosConcluidos: courses.filter((course) => courseState(course.aulas) === "concluida").length,
        minutosAssistidos: watchedMinutes(courses),
        aulasTotal: courses.reduce((sum, course) => sum + course.aulas.length, 0),
        cursosTotal: courses.length,
        minutosTotal: Math.floor(courses.reduce((sum, course) => sum + totalDurationSeconds(course.aulas), 0) / 60),
    }
}

/** A conclusão automática vale quando o ponto mais adiante chega a 90% da duração. */
export function shouldAutoComplete(maisAdianteSegundos: number, duracaoSegundos: number): boolean {
    return duracaoSegundos > 0 && maisAdianteSegundos >= duracaoSegundos * AUTO_COMPLETE_RATIO
}

/**
 * A gravação CRUZOU os 90% agora (antes ainda não tinha chegado). Só o cruzamento conclui sozinho: depois de
 * "Desmarcar conclusão" o ponto mais adiante continua além dos 90% e a próxima gravação não pode concluir de novo.
 */
export function crossedAutoComplete(antes: number | null, depois: number, duracaoSegundos: number): boolean {
    if (!shouldAutoComplete(depois, duracaoSegundos)) return false
    return antes === null || !shouldAutoComplete(antes, duracaoSegundos)
}

/** Limita um valor recebido a `[0, duração]` (duração desconhecida não limita por cima); inválido vira 0. */
export function clampSeconds(value: number, duracaoSegundos: number): number {
    if (!Number.isFinite(value) || value < 0) return 0
    return duracaoSegundos > 0 ? Math.min(value, duracaoSegundos) : value
}

/**
 * Onde o vídeo retoma: só se a pessoa parou entre os 5 s e (duração − 10 s) e a aula não está concluída
 * (aula concluída sempre começa do início). Fora disso, 0.
 */
export function resumePosition(lesson: LessonLike): number {
    const progress = lesson.progresso
    const duration = lesson.duracaoSegundos
    if (!progress || progress.concluida || !(duration > 0)) return 0
    const position = progress.posicaoSegundos
    return position >= RESUME_MIN_SECONDS && position <= duration - RESUME_TAIL_SECONDS ? position : 0
}

export type CourseCtaKind = "comecar" | "continuar" | "rever"

export const COURSE_CTA_LABEL: Record<CourseCtaKind, string> = { comecar: "Começar o curso", continuar: "Continuar", rever: "Rever o curso" }

/** Botão principal do curso e a aula que ele abre (na ordem do curso). */
export function courseCta<L extends LessonLike>(lessons: readonly L[]): { kind: CourseCtaKind; label: string; lesson: L } | null {
    const first = lessons[0]
    if (!first) return null
    const state = courseState(lessons)
    if (state === "concluida") return { kind: "rever", label: COURSE_CTA_LABEL.rever, lesson: first }
    if (state === "nao_iniciada") return { kind: "comecar", label: COURSE_CTA_LABEL.comecar, lesson: first }
    return { kind: "continuar", label: COURSE_CTA_LABEL.continuar, lesson: lessons.find((lesson) => !lesson.progresso?.concluida) ?? first }
}

/** Referência leve de uma aula (com o percentual assistido) para os blocos do início e a ajuda de tela. */
export const toLessonRef = (lesson: LessonWithTitles): StudentLessonRefDto => ({
    aulaId: lesson.id,
    cursoSlug: lesson.cursoSlug,
    cursoTitulo: lesson.cursoTitulo,
    titulo: lesson.titulo,
    capaUrl: lesson.capaUrl,
    duracaoSegundos: lesson.duracaoSegundos,
    percentAssistido: lessonWatchedPercent(lesson),
})

/** "Continue de onde parou": a aula em andamento (não concluída) com a gravação mais recente. */
export function pickContinue(courses: ReadonlyArray<CourseLike<LessonWithTitles>>): StudentLessonRefDto | null {
    let best: LessonWithTitles | null = null
    let bestTime = -Infinity
    for (const lesson of courses.flatMap((course) => course.aulas)) {
        if (lessonState(lesson.progresso) !== "em_andamento") continue
        const time = lesson.progresso?.atualizadoEm ? Date.parse(lesson.progresso.atualizadoEm) : 0
        if (best === null || time > bestTime) {
            best = lesson
            bestTime = time
        }
    }
    return best ? toLessonRef(best) : null
}

/**
 * "Comece por aqui": só quando não há progresso em nenhum curso liberado. Mostra a primeira aula do curso de
 * boas-vindas e, se ele não estiver liberado (ou nenhum tiver a marca), a do primeiro curso liberado.
 */
export function pickStartHere(courses: ReadonlyArray<CourseLike<LessonWithTitles>>): StudentLessonRefDto | null {
    const lessons = courses.flatMap((course) => course.aulas)
    if (lessons.length === 0) return null
    if (lessons.some((lesson) => lessonState(lesson.progresso) !== "nao_iniciada")) return null
    const welcome = courses.find((course) => course.boasVindas && course.aulas.length > 0)
    const target = welcome ?? courses.find((course) => course.aulas.length > 0)
    const first = target?.aulas[0]
    return first ? toLessonRef(first) : null
}

export interface CompletedEmptyAction {
    label: string
    aula: StudentLessonRefDto
}

/**
 * Botão do estado vazio de "Aulas concluídas": "Continuar" na aula de "Continue de onde parou" quando há aula em
 * andamento; senão "Começar a aprender" na aula de "Comece por aqui"; sem aula possível, nenhum botão.
 */
export function completedEmptyAction(courses: ReadonlyArray<CourseLike<LessonWithTitles>>): CompletedEmptyAction | null {
    const next = pickContinue(courses)
    if (next) return { label: "Continuar", aula: next }
    const start = pickStartHere(courses)
    return start ? { label: "Começar a aprender", aula: start } : null
}
