import type { StudentCatalogDto, StudentCourseDto, StudentLessonDetailDto, StudentLessonDto, StudentProgressDto } from "../student-types"

/**
 * Aplica o progresso de uma aula aos dados guardados no cache da área dos alunos (módulo PURO), para a resposta
 * otimista aparecer no menu, nos cartões, no curso e na aula ao mesmo tempo. Dados de outro formato passam intactos.
 */

type Patch = (current: StudentProgressDto | null) => StudentProgressDto | null

const patchLesson = (lesson: StudentLessonDto, aulaId: string, patch: Patch): StudentLessonDto => (lesson.id === aulaId ? { ...lesson, progresso: patch(lesson.progresso) } : lesson)
const patchCourse = (course: StudentCourseDto, aulaId: string, patch: Patch): StudentCourseDto =>
    course.aulas.some((lesson) => lesson.id === aulaId) ? { ...course, aulas: course.aulas.map((lesson) => patchLesson(lesson, aulaId, patch)) } : course

const isObject = (data: unknown): data is Record<string, unknown> => typeof data === "object" && data !== null && !Array.isArray(data)

export function applyProgressToCache(data: unknown, aulaId: string, patch: Patch): unknown {
    if (!isObject(data)) return data
    if ("cursos" in data && Array.isArray(data.cursos)) {
        const catalog = data as unknown as StudentCatalogDto
        return { ...catalog, cursos: catalog.cursos.map((course) => patchCourse(course, aulaId, patch)) }
    }
    if ("curso" in data && "aula" in data) {
        const detail = data as unknown as StudentLessonDetailDto
        return { ...detail, curso: patchCourse(detail.curso, aulaId, patch), aula: patchLesson(detail.aula, aulaId, patch) }
    }
    if ("aulas" in data && Array.isArray(data.aulas) && "slug" in data) return patchCourse(data as unknown as StudentCourseDto, aulaId, patch)
    return data
}

/** Progresso de partida para quando a aula ainda não tem registro. */
export const EMPTY_PROGRESS: StudentProgressDto = { posicaoSegundos: 0, maisAdianteSegundos: 0, concluida: false, concluidaEm: null, atualizadoEm: null }

export const withCompletion = (concluida: boolean): Patch => (current) => ({
    ...(current ?? EMPTY_PROGRESS),
    concluida,
    concluidaEm: concluida ? new Date().toISOString() : null,
})

export const withServerProgress = (progress: StudentProgressDto): Patch => () => progress

/**
 * Guarda no cache onde a pessoa parou (posição e ponto mais adiante, que só cresce), sem mexer na conclusão. Assim,
 * reabrir a aula a partir do cache já retoma da posição certa, sem esperar nem depender da consulta ao servidor.
 */
export const withPosition = (posicaoSegundos: number, maisAdianteSegundos: number): Patch => (current) => {
    const base = current ?? EMPTY_PROGRESS
    return { ...base, posicaoSegundos, maisAdianteSegundos: Math.max(base.maisAdianteSegundos, maisAdianteSegundos), atualizadoEm: new Date().toISOString() }
}
