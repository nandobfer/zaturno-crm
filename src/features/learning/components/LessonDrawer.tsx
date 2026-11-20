"use client"

import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import axios from "axios"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Drawer } from "@/components/zaturno/drawer"
import { apiErrorMessage } from "@/lib/api"
import { learningKeys } from "../hooks/learning-keys"
import { useLessonForm } from "../hooks/useLessonForm"
import { useLessonMutations } from "../hooks/useLearningMutations"
import { formValuesToContent, lessonToFormValues } from "../schemas/lesson-form.schema"
import type { CourseDetailDto, LessonDto } from "../types"
import { lessonPublishPending, type LessonPublishField, type LessonPublishPendency } from "../utils/publish-requirements"
import { LessonActions } from "./LessonActions"
import { LessonChaptersEditor } from "./LessonChaptersEditor"
import { LessonContentFields } from "./LessonContentFields"
import { LessonCoverField } from "./LessonCoverField"
import { LessonPublishPending } from "./LessonPublishPending"
import { LessonVideoSection } from "./LessonVideoSection"
import { StatusLozenge } from "./StatusLozenge"

interface LessonDrawerProps {
    course: CourseDetailDto
    /** Aula gravada aberta; `null` na "Nova aula" (que só passa a existir no primeiro envio ou Salvar). */
    lesson: LessonDto | null
    isNew: boolean
    open: boolean
    onClose: () => void
    onCreated: (lesson: LessonDto) => void
}

/** Painel lateral da aula: vídeo, capa, conteúdo, capítulos, rodapé fixo (Salvar/Publicar) e ações. */
export function LessonDrawer({ course, lesson, isNew, open, onClose, onCreated }: LessonDrawerProps) {
    const queryClient = useQueryClient()
    const { create, update, publish } = useLessonMutations(course.slug)
    const { form, isDirty } = useLessonForm(lesson, open)
    const videoRef = useRef<HTMLVideoElement | null>(null)
    const pendingRef = useRef<HTMLDivElement>(null)
    const [pending, setPending] = useState<LessonPublishPendency[]>([])
    const [discardOpen, setDiscardOpen] = useState(false)
    const missing = new Set<LessonPublishField>(pending.map((item) => item.field))
    const busy = create.isPending || update.isPending || publish.isPending

    useEffect(() => {
        if (pending.length > 0) pendingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    }, [pending])

    function remember(saved: LessonDto) {
        queryClient.setQueryData<LessonDto[]>(learningKeys.lessons(course.slug), (current) => (current ? (current.some((item) => item.id === saved.id) ? current.map((item) => (item.id === saved.id ? saved : item)) : [...current, saved]) : [saved]))
        void queryClient.invalidateQueries({ queryKey: learningKeys.all })
    }

    /** Fecha o painel e limpa o aviso "Para publicar, falta:" (a próxima abertura começa limpa). */
    function closeNow() {
        setPending([])
        onClose()
    }

    function requestClose() {
        if (isDirty) setDiscardOpen(true)
        else closeNow()
    }

    const save = form.handleSubmit(async (values) => {
        try {
            const content = formValuesToContent(values)
            const saved = lesson ? await update.mutateAsync({ id: lesson.id, content }) : await create.mutateAsync(content)
            remember(saved)
            form.reset(lessonToFormValues(saved))
            toast.success("Aula salva.")
            if (!lesson) onCreated(saved)
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível salvar a aula."))
        }
    })

    const publishNow = form.handleSubmit(async (values) => {
        const missingNow = lessonPublishPending({ titulo: values.titulo, descricao: values.descricao, aprendizados: values.aprendizados, hasVideo: Boolean(lesson?.video) })
        setPending(missingNow)
        if (missingNow.length > 0 || !lesson) return
        try {
            const saved = await publish.mutateAsync({ id: lesson.id, content: formValuesToContent(values) })
            remember(saved)
            form.reset(lessonToFormValues(saved))
            toast.success(course.status === "publicado" ? "Aula publicada. Já aparece no curso." : "Aula publicada. Publique o curso para ela aparecer no Aprender.")
        } catch (error) {
            const details = axios.isAxiosError(error) ? (error.response?.data as { code?: string; details?: LessonPublishPendency[] } | undefined) : undefined
            if (details?.code === "LESSON_INCOMPLETE" && Array.isArray(details.details)) setPending(details.details)
            else toast.error(apiErrorMessage(error, "Não foi possível publicar a aula."))
        }
    })

    return (
        <>
            <Drawer
                open={open}
                onOpenChange={(next) => (next ? undefined : requestClose())}
                size="lg"
                title={lesson ? lesson.titulo || "Aula sem título" : "Nova aula"}
                description={lesson ? <StatusLozenge status={lesson.status} kind="lesson" /> : undefined}
                footer={
                    <>
                        {lesson && <LessonActions slug={course.slug} lesson={lesson} onDeleted={closeNow} />}
                        <span className="flex-1" />
                        <Button onClick={requestClose} disabled={busy}>
                            Fechar
                        </Button>
                        <Button onClick={() => void save()} disabled={!isDirty} isLoading={create.isPending || update.isPending}>
                            Salvar
                        </Button>
                        {lesson?.status !== "publicada" && (
                            <Button appearance="primary" onClick={() => void publishNow()} isLoading={publish.isPending}>
                                Publicar
                            </Button>
                        )}
                    </>
                }
            >
                <form noValidate className="space-y-6" onSubmit={(event) => { event.preventDefault(); void save() }}>
                    <LessonPublishPending ref={pendingRef} pending={pending} />
                    <LessonVideoSection
                        cursoSlug={course.slug}
                        lesson={lesson}
                        videoRef={videoRef}
                        error={missing.has("video") ? "Obrigatório para publicar." : undefined}
                        onUploaded={(saved) => {
                            remember(saved)
                            setPending((current) => current.filter((item) => item.field !== "video"))
                            if (!lesson) onCreated(saved)
                        }}
                    />
                    {lesson ? (
                        <LessonCoverField slug={course.slug} lesson={lesson} />
                    ) : (
                        isNew && <p className="text-body text-subtle">A capa sai do vídeo. Envie o vídeo para escolher a capa.</p>
                    )}
                    <LessonContentFields form={form} missing={missing} />
                    <LessonChaptersEditor form={form} currentTime={() => (videoRef.current ? videoRef.current.currentTime : null)} />
                </form>
            </Drawer>
            <ConfirmDialog
                open={discardOpen}
                onOpenChange={setDiscardOpen}
                title="Descartar as alterações desta aula?"
                description="O que você preencheu será perdido."
                confirmLabel="Descartar"
                cancelLabel="Continuar editando"
                onConfirm={() => {
                    form.reset(lessonToFormValues(lesson))
                    closeNow()
                }}
            />
        </>
    )
}
