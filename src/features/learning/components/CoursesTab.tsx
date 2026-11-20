"use client"

import { useMemo } from "react"
import { Search } from "@/components/zaturno/search"
import { Select } from "@/components/zaturno/select"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Button } from "@/components/zaturno/button"
import { ErrorState } from "@/components/feedback/ErrorState"
import { SortableList } from "@/components/crm/sortable-list"
import { useCourseMutations } from "../hooks/useLearningMutations"
import { useAccessOptions, useCourses } from "../hooks/useLearningQueries"
import { COURSE_STATUS_LABELS } from "../constants"
import { countByStatus, filterCourses, isCourseListFiltered, type CourseListFilters, type CourseStatusFilter } from "../utils/course-filters"
import { CourseRow } from "./CourseRow"

interface CoursesTabProps {
    filters: CourseListFilters
    onFiltersChange: (patch: Partial<CourseListFilters>) => void
    onNewCourse: () => void
}

const STATUS_LABEL: Record<CourseStatusFilter, string> = { todos: "Todos", ...COURSE_STATUS_LABELS }
const REORDER_HINT = "Arraste pela alça para mudar a ordem. É a mesma ordem do menu e do início do Aprender."

/** Aba Cursos: busca, filtro de status, lista ordenável (a mesma ordem do Aprender) e os estados vazios. */
export function CoursesTab({ filters, onFiltersChange, onNewCourse }: CoursesTabProps) {
    const { data: courses, isLoading, isError, refetch } = useCourses()
    const { data: options } = useAccessOptions()
    const { reorder } = useCourseMutations()
    const counts = useMemo(() => countByStatus(courses ?? []), [courses])
    const visible = useMemo(() => filterCourses(courses ?? [], filters), [courses, filters])
    const filtered = isCourseListFiltered(filters)

    if (isLoading) {
        return (
            <div className="space-y-2" role="status" aria-label="Carregando cursos">
                {[0, 1, 2].map((i) => (
                    <Skeleton key={i} shape="rect" height="5rem" />
                ))}
            </div>
        )
    }
    if (isError) return <ErrorState title="Não foi possível carregar os cursos" onRetry={() => void refetch()} />
    if (!courses || courses.length === 0) {
        return (
            <EmptyState
                icon="folder-open"
                title="Nenhum curso cadastrado"
                description="Crie o primeiro curso e envie as aulas em vídeo."
                action={
                    <Button appearance="primary" iconBefore="plus" onClick={onNewCourse}>
                        Novo curso
                    </Button>
                }
            />
        )
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
                <Search
                    label="Buscar curso"
                    placeholder="Buscar curso"
                    className="min-w-[14rem] flex-1"
                    value={filters.busca}
                    onValueChange={(busca) => onFiltersChange({ busca })}
                    resultsText={`${visible.length} ${visible.length === 1 ? "curso encontrado" : "cursos encontrados"}`}
                />
                <Select
                    label="Status"
                    isLabelHidden
                    className="w-full sm:w-56"
                    value={filters.status}
                    onValueChange={(status) => onFiltersChange({ status: status as CourseStatusFilter })}
                    options={(Object.keys(STATUS_LABEL) as CourseStatusFilter[]).map((value) => ({ value, label: `${STATUS_LABEL[value]} (${counts[value]})` }))}
                />
            </div>

            {visible.length === 0 ? (
                <EmptyState icon="search" title="Nenhum curso encontrado" description="Tente outra palavra ou volte para Todos." />
            ) : (
                <>
                    <p className="pb-2 text-body text-subtle">{filtered ? "Para mudar a ordem, limpe a busca e o filtro." : REORDER_HINT}</p>
                    <SortableList
                        items={visible}
                        getId={(course) => course.id}
                        label="Cursos"
                        handleLabel={(course) => `Arrastar o curso ${course.titulo}`}
                        handleTooltip={REORDER_HINT}
                        disabled={filtered}
                        onReorder={(ids) => reorder.mutate(ids)}
                        renderItem={(course, drag) => <CourseRow course={course} options={options} drag={drag} />}
                    />
                </>
            )}
        </div>
    )
}
