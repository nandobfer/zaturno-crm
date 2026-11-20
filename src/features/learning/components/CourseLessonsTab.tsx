"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { SortableList } from "@/components/crm/sortable-list"
import { learningKeys } from "../hooks/learning-keys"
import { useLessonMutations } from "../hooks/useLearningMutations"
import { useLessons } from "../hooks/useLearningQueries"
import type { CourseDetailDto, LessonDto } from "../types"
import { FirstLessonUpload } from "./FirstLessonUpload"
import { LessonDrawer } from "./LessonDrawer"
import { LessonRow } from "./LessonRow"

/** Aba Aulas: lista ordenável, "Nova aula" (painel lateral vazio) e o envio direto quando o curso não tem aulas. */
export function CourseLessonsTab({ course }: { course: CourseDetailDto }) {
    const { data: lessons, isLoading, isError, refetch } = useLessons(course.slug)
    const { reorder } = useLessonMutations(course.slug)
    const queryClient = useQueryClient()
    /** `null` = fechado; `"new"` = aula que ainda não existe; ou o id da aula aberta. */
    const [openId, setOpenId] = useState<string | "new" | null>(null)

    function opened(lesson: LessonDto, message?: string) {
        if (message) toast.success(message)
        // A aula acabou de nascer: entra no cache já, para o painel abrir sem esperar a lista recarregar.
        queryClient.setQueryData<LessonDto[]>(learningKeys.lessons(course.slug), (current) => (current?.some((item) => item.id === lesson.id) ? current : [...(current ?? []), lesson]))
        void queryClient.invalidateQueries({ queryKey: learningKeys.all })
        setOpenId(lesson.id)
    }

    if (isLoading) return <Skeleton shape="rect" height="12rem" />
    if (isError || !lessons) return <ErrorState title="Não foi possível carregar as aulas" onRetry={() => void refetch()} />

    const openLesson = openId && openId !== "new" ? (lessons.find((lesson) => lesson.id === openId) ?? null) : null

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-body text-subtle">Só aulas publicadas aparecem no Aprender. A ordem abaixo é a ordem do curso.</p>
                <Button appearance="primary" iconBefore="plus" onClick={() => setOpenId("new")}>
                    Nova aula
                </Button>
            </div>

            {lessons.length === 0 ? (
                <div className="space-y-3">
                    <EmptyState icon="file-up" title="Nenhuma aula" description="Envie o vídeo da primeira aula para começar." size="sm" />
                    <FirstLessonUpload slug={course.slug} onUploaded={(lesson) => opened(lesson, "Vídeo enviado. Complete os dados da aula.")} />
                </div>
            ) : (
                <SortableList
                    items={lessons}
                    getId={(lesson) => lesson.id}
                    label="Aulas"
                    handleLabel={(lesson) => `Arrastar a aula ${lesson.titulo || "sem título"}`}
                    onReorder={(ids) => reorder.mutate(ids)}
                    renderItem={(lesson, drag) => <LessonRow lesson={lesson} number={lessons.indexOf(lesson) + 1} drag={drag} onOpen={() => setOpenId(lesson.id)} />}
                />
            )}

            <LessonDrawer course={course} lesson={openLesson} isNew={openId === "new"} open={openId !== null} onClose={() => setOpenId(null)} onCreated={(lesson) => setOpenId(lesson.id)} />
        </div>
    )
}
