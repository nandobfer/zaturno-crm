"use client"

import { useMemo } from "react"
import { Search } from "@/components/zaturno/search"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/zaturno/empty-state"
import { OptionTabs } from "@/components/crm/option-tabs"
import { ErrorState } from "@/components/feedback/ErrorState"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useStudentFilters } from "../../hooks/useStudentFilters"
import { useStudentCatalog } from "../../hooks/useStudentQueries"
import { coursesCountLabel } from "../../utils/lessons-count-label"
import { ALL_CATEGORIES, searchStudentCatalog } from "../../utils/student-search"
import { FoundLessons } from "./FoundLessons"
import { StudentCourseGrid } from "./StudentCourseGrid"
import { StudentEmptyState } from "./StudentEmptyState"

const DESCRIPTION = "Todos os cursos do Zaturno. Busque por uma tela, uma tarefa ou uma palavra."

/**
 * Tela Cursos: busca tolerante a erro de digitação (só no que a pessoa vê) e filtro de categoria. Os dois ficam no
 * endereço da página (`?q=&categoria=`), então dá para compartilhar o link e voltar com o filtro.
 */
export function StudentCoursesPage() {
    const { data, isLoading, refetch } = useStudentCatalog()
    const [filters, setFilters] = useStudentFilters()

    const categories = data?.categorias ?? []
    // Categoria do endereço que não existe mais (ou sem curso liberado) volta para "Todos".
    const categoriaId = categories.some((category) => category.id === filters.categoria) ? filters.categoria : ALL_CATEGORIES
    const result = useMemo(() => searchStudentCatalog(data?.cursos ?? [], filters.q, categoriaId), [data, filters.q, categoriaId])

    if (isLoading) return <Skeleton shape="rect" height="24rem" />
    if (!data) return <ErrorState title="Não foi possível carregar os cursos" onRetry={() => void refetch()} />

    const searching = filters.q.trim() !== ""
    const empty = result.cursos.length === 0 && result.aulas.length === 0

    return (
        <div className="space-y-6">
            <PageHeader title={PAGE_TITLES.learningCourses} description={DESCRIPTION} />
            {data.cursos.length === 0 ? (
                <StudentEmptyState />
            ) : (
                <>
                    <div className="space-y-3">
                        <Search
                            label="Buscar cursos e aulas"
                            placeholder="Buscar: campanha, proposta, planilha..."
                            value={filters.q}
                            onValueChange={(q) => setFilters((current) => ({ ...current, q }))}
                            resultsText={searching ? coursesCountLabel(result.cursos.length) : undefined}
                        />
                        {categories.length > 0 && (
                            <OptionTabs
                                aria-label="Categoria"
                                value={categoriaId}
                                onChange={(categoria) => setFilters((current) => ({ ...current, categoria }))}
                                options={[{ value: ALL_CATEGORIES, label: "Todos" }, ...categories.map((category) => ({ value: category.id, label: category.nome }))]}
                            />
                        )}
                    </div>
                    {empty ? (
                        <EmptyState icon="search" headingLevel={2} title="Nenhum curso encontrado" description="Tente outra palavra ou volte para Todos." />
                    ) : (
                        <>
                            {searching && result.aulas.length > 0 && <FoundLessons lessons={result.aulas} />}
                            {result.cursos.length > 0 && (
                                <section aria-labelledby="cursos-encontrados" className="space-y-3">
                                    <h2 id="cursos-encontrados" className="text-heading-small font-semibold text-default">
                                        {searching ? "Cursos encontrados" : "Cursos"}
                                    </h2>
                                    <StudentCourseGrid courses={result.cursos} label="Cursos" />
                                </section>
                            )}
                        </>
                    )}
                </>
            )}
        </div>
    )
}
