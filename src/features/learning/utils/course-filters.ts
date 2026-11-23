import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { normalizeText } from "@/lib/text/search"
import { COURSE_STATUS_VALUES } from "../constants"

import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"

/** Abas de Administração › Cursos, cada uma no caminho (`/administracao/cursos/categorias`, ZC-27). */
export const COURSE_LIST_SCREEN_TABS = [
    { id: "cursos", label: "Cursos" },
    { id: "categorias", label: "Categorias" },
] as const satisfies readonly ScreenTab[]
export const COURSE_TABS = COURSE_LIST_SCREEN_TABS.map((tab) => tab.id)
export type CourseTab = (typeof COURSE_LIST_SCREEN_TABS)[number]["id"]
export const COURSE_STATUS_FILTERS = ["todos", ...COURSE_STATUS_VALUES] as const
export type CourseStatusFilter = (typeof COURSE_STATUS_FILTERS)[number]

export interface CourseListFilters {
    busca: string
    status: CourseStatusFilter
}

export const DEFAULT_COURSE_FILTERS: CourseListFilters = { busca: "", status: "todos" }

export const COURSE_FILTER_SCHEMA: UrlFilterSchema<CourseListFilters> = {
    busca: urlFilterCodecs.string(),
    status: urlFilterCodecs.string(COURSE_STATUS_FILTERS),
}

/** Com busca ou filtro ativos não dá para reordenar (a lista mostrada não é a lista toda). */
export const isCourseListFiltered = (filters: Pick<CourseListFilters, "busca" | "status">) => filters.busca.trim() !== "" || filters.status !== "todos"

export function filterCourses<T extends { titulo: string; status: string }>(courses: readonly T[], filters: Pick<CourseListFilters, "busca" | "status">): T[] {
    const term = normalizeText(filters.busca)
    return courses.filter((course) => (filters.status === "todos" || course.status === filters.status) && (!term || normalizeText(course.titulo).includes(term)))
}

export function countByStatus(courses: ReadonlyArray<{ status: string }>): Record<CourseStatusFilter, number> {
    const counts: Record<CourseStatusFilter, number> = { todos: courses.length, rascunho: 0, publicado: 0, arquivado: 0 }
    for (const course of courses) if (course.status in counts) counts[course.status as keyof typeof counts] += 1
    return counts
}
