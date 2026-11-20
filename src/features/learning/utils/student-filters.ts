import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { ALL_CATEGORIES } from "./student-search"

/** Busca e categoria da tela Cursos, guardadas no endereço (padrões omitidos). */
export interface StudentCourseFilters {
    q: string
    categoria: string
}

export const DEFAULT_STUDENT_FILTERS: StudentCourseFilters = { q: "", categoria: ALL_CATEGORIES }

export const STUDENT_FILTER_SCHEMA: UrlFilterSchema<StudentCourseFilters> = {
    q: urlFilterCodecs.string(),
    categoria: urlFilterCodecs.string(),
}
