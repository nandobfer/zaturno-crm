"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useStudentCatalog, useStudentHome } from "../../hooks/useStudentQueries"
import { safeReturnPath, screenForCompanyPath } from "../../utils/help-origin"
import { ContinueCard } from "./ContinueCard"
import { ScreenHelpBlock } from "./ScreenHelpBlock"
import { StudentCourseGrid } from "./StudentCourseGrid"
import { StudentEmptyState } from "./StudentEmptyState"
import { StudentStats } from "./StudentStats"
import { COURSES_LIST_PATH } from "./student-paths"

const DESCRIPTION = "Cursos curtos em vídeo, gravados no próprio Zaturno, para usar cada tela no seu ritmo."

/**
 * Início do Aprender. A origem do botão de ajuda vem do endereço (`?empresa=<slug>&voltar=<caminho>`): `voltar` só
 * vale se for um caminho interno da própria empresa; senão o botão volta para a home da empresa. A empresa em si
 * (inexistente, inativa ou sem acesso) é conferida no servidor, que a ignora em silêncio.
 */
export function StudentHomePage() {
    const params = useSearchParams()
    const empresa = params.get("empresa")?.trim() || null
    const returnPath = empresa ? safeReturnPath(params.get("voltar"), empresa) : null
    const tela = empresa && returnPath ? (screenForCompanyPath(returnPath, empresa)?.href ?? null) : null

    const catalog = useStudentCatalog()
    const home = useStudentHome({ empresa, tela })

    if (home.isLoading || catalog.isLoading) return <Skeleton shape="rect" height="24rem" />
    if (!home.data || !catalog.data) {
        return <ErrorState title="Não foi possível carregar o Aprender" onRetry={() => void Promise.all([home.refetch(), catalog.refetch()])} />
    }

    const { ajuda, continuar, comeceAqui, numeros, semCursos } = home.data
    const courses = catalog.data.cursos

    return (
        <div className="space-y-6">
            <PageHeader title={PAGE_TITLES.learning} description={DESCRIPTION} />
            {ajuda && <ScreenHelpBlock ajuda={ajuda} returnHref={returnPath ?? `/${ajuda.empresa.slug}`} />}
            {semCursos || courses.length === 0 ? (
                <StudentEmptyState />
            ) : (
                <>
                    {continuar && <ContinueCard kind="continuar" aula={continuar} />}
                    {!continuar && comeceAqui && <ContinueCard kind="comecar" aula={comeceAqui} />}
                    <StudentStats stats={numeros} />
                    <section aria-labelledby="aprender-cursos" className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 id="aprender-cursos" className="text-heading-small font-semibold text-default">
                                Cursos
                            </h2>
                            <Button asChild appearance="link">
                                <Link href={COURSES_LIST_PATH}>Ver todos e buscar</Link>
                            </Button>
                        </div>
                        <StudentCourseGrid courses={courses} label="Cursos liberados para você" />
                    </section>
                </>
            )}
        </div>
    )
}
