"use client"

import { toast } from "sonner"
import { uploadCoverFile } from "../hooks/useCoverUpload"
import { useLessonMutations } from "../hooks/useLearningMutations"
import type { LessonDto } from "../types"
import { CoverUploadField } from "./CoverUploadField"

/** Capa da aula: o quadro tirado do vídeo ou uma imagem enviada. Grava na hora, sem depender do Salvar. */
export function LessonCoverField({ slug, lesson }: { slug: string; lesson: LessonDto }) {
    const { confirmCover, resetCover } = useLessonMutations(slug)
    return (
        <CoverUploadField
            label="Capa"
            url={lesson.capaUrl}
            uploaded={lesson.capaOrigem === "enviada"}
            automaticText="Quadro tirado do vídeo."
            resetLabel="Usar o quadro do vídeo"
            onUpload={async (file) => {
                const key = await uploadCoverFile({ lessonId: lesson.id }, file)
                await confirmCover.mutateAsync({ id: lesson.id, key, nomeArquivo: file.name })
                toast.success("Capa da aula atualizada.")
            }}
            onReset={async () => {
                await resetCover.mutateAsync(lesson.id)
                toast.success("Capa da aula atualizada.")
            }}
        />
    )
}
