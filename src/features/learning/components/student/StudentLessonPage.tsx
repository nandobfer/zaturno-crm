"use client"

import { useCallback, useState } from "react"
import axios from "axios"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { useDocumentTitle } from "@/features/layout/hooks/useDocumentTitle"
import { useStudentLesson } from "../../hooks/useStudentQueries"
import type { StudentLessonDetailDto } from "../../student-types"
import { LessonActions } from "./LessonActions"
import { LessonCompletionNotice } from "./LessonCompletionNotice"
import { LessonLearnings } from "./LessonLearnings"
import { LessonMedia } from "./LessonMedia"
import { StudentLessonList } from "./StudentLessonList"
import { StudentNotFound } from "./StudentNotFound"
import { courseHref } from "./student-paths"

/** Tela da aula. Aula de outro curso, não publicada ou de curso não liberado: a mesma página "não encontrado". */
export function StudentLessonPage({ slug, aulaId }: { slug: string; aulaId: string }) {
    const { data, isLoading, error, refetch } = useStudentLesson(slug, aulaId)
    useDocumentTitle(data?.aula.titulo)

    const refreshVideoUrl = useCallback(async () => {
        const result = await refetch()
        return result.data?.videoUrl ?? null
    }, [refetch])

    if (isLoading) return <Skeleton shape="rect" height="24rem" />
    // Acesso retirado no meio da aula (a gravação ou a renovação do vídeo dá 404): vira "não encontrado" na hora.
    if (axios.isAxiosError(error) && error.response?.status === 404) return <StudentNotFound />
    if (!data) return <ErrorState title="Não foi possível carregar a aula" onRetry={() => void refetch()} />
    return <LessonView key={data.aula.id} detail={data} refreshVideoUrl={refreshVideoUrl} />
}

interface LessonViewProps {
    detail: StudentLessonDetailDto
    refreshVideoUrl: () => Promise<string | null>
}

function LessonView({ detail, refreshVideoUrl }: LessonViewProps) {
    const { aula, curso } = detail
    const concluida = Boolean(aula.progresso?.concluida)
    const [noticeOn, setNoticeOn] = useState(false)
    const index = curso.aulas.findIndex((item) => item.id === aula.id)
    const next = curso.aulas[index + 1] ?? null

    return (
        <div className="space-y-6">
            <PageHeader title={aula.titulo} trail={{ label: curso.titulo, href: courseHref(curso.slug) }} description={aula.descricao || undefined} />
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <div className="min-w-0 space-y-4">
                    <LessonMedia detail={detail} concluida={concluida} refreshVideoUrl={refreshVideoUrl} onAutoCompleted={() => setNoticeOn(true)}>
                        <LessonActions aulaId={aula.id} concluida={concluida} next={next} onToggled={setNoticeOn} />
                        <LessonCompletionNotice visible={noticeOn && concluida} next={next} />
                    </LessonMedia>
                    <LessonLearnings aprendizados={aula.aprendizados} />
                </div>
                <aside aria-labelledby="aulas-do-curso" className="min-w-0 space-y-3">
                    <h2 id="aulas-do-curso" className="text-heading-small font-semibold text-default">
                        Aulas do curso
                    </h2>
                    <StudentLessonList lessons={curso.aulas} label="Aulas do curso" currentId={aula.id} />
                </aside>
            </div>
        </div>
    )
}
