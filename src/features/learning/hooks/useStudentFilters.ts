"use client"

import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { DEFAULT_STUDENT_FILTERS, STUDENT_FILTER_SCHEMA } from "../utils/student-filters"

/** Busca e categoria da tela Cursos, guardadas no endereço (padrões omitidos). */
export const useStudentFilters = () => useUrlFilters(DEFAULT_STUDENT_FILTERS, STUDENT_FILTER_SCHEMA)
