import Fuse from "fuse.js"
import type { StudentCourseDto, StudentLessonDto } from "../student-types"

/**
 * Busca da tela Cursos (módulo PURO), tolerante a erro de digitação (fuse.js) e só sobre o que a pessoa vê:
 * título e descrição do curso; título, descrição e aprendizados da aula.
 */

export const ALL_CATEGORIES = "todos"

export interface StudentSearchResult {
    /** Aulas encontradas (vazio sem busca). */
    aulas: StudentLessonDto[]
    /** Cursos das aulas encontradas mais os que casam pelo título ou pela descrição, na ordem do painel. */
    cursos: StudentCourseDto[]
}

const FUSE_OPTIONS = { threshold: 0.35, ignoreLocation: true, ignoreDiacritics: true } as const

interface LessonDoc {
    lesson: StudentLessonDto
    titulo: string
    descricao: string
    aprendizados: string
}

export function filterByCategory(courses: readonly StudentCourseDto[], categoriaId: string): StudentCourseDto[] {
    return categoriaId === ALL_CATEGORIES ? [...courses] : courses.filter((course) => course.categoriaId === categoriaId)
}

export function searchStudentCatalog(courses: readonly StudentCourseDto[], query: string, categoriaId: string = ALL_CATEGORIES): StudentSearchResult {
    const scoped = filterByCategory(courses, categoriaId)
    const term = query.trim()
    if (!term) return { aulas: [], cursos: scoped }

    const docs: LessonDoc[] = scoped.flatMap((course) =>
        course.aulas.map((lesson) => ({
            lesson,
            titulo: lesson.titulo,
            descricao: lesson.descricao,
            aprendizados: lesson.aprendizados.map((item) => `${item.titulo} ${item.detalhe}`).join(" "),
        })),
    )
    const lessonFuse = new Fuse(docs, {
        ...FUSE_OPTIONS,
        keys: [
            { name: "titulo", weight: 3 },
            { name: "descricao", weight: 1.5 },
            { name: "aprendizados", weight: 1 },
        ],
    })
    const courseFuse = new Fuse(scoped as StudentCourseDto[], {
        ...FUSE_OPTIONS,
        keys: [
            { name: "titulo", weight: 3 },
            { name: "descricao", weight: 1 },
        ],
    })

    const aulas = lessonFuse.search(term).map((hit) => hit.item.lesson)
    const ids = new Set(aulas.map((lesson) => lesson.cursoId))
    for (const hit of courseFuse.search(term)) ids.add(hit.item.id)
    return { aulas, cursos: scoped.filter((course) => ids.has(course.id)) }
}
