"use client"

import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { COURSE_FILTER_SCHEMA, DEFAULT_COURSE_FILTERS } from "../utils/course-filters"

/** Aba, busca e filtro de status da lista de cursos, guardados na URL (padrões omitidos). */
export const useCourseFilters = () => useUrlFilters(DEFAULT_COURSE_FILTERS, COURSE_FILTER_SCHEMA)
