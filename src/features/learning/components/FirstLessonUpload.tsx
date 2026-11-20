"use client"

import { useRef } from "react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Progress } from "@/components/ui/progress"
import { apiErrorMessage } from "@/lib/api"
import { useMultipartVideoUpload } from "../hooks/useMultipartVideoUpload"
import type { LessonDto } from "../types"

interface FirstLessonUploadProps {
    slug: string
    onUploaded: (lesson: LessonDto) => void
}

const PHASE_TEXT = { reading: "Lendo o vídeo…", uploading: "Enviando o vídeo…", finishing: "Finalizando…", idle: "" } as const

/**
 * "Vídeo da primeira aula": curso sem aulas. Escolhido o vídeo, o envio começa; a aula só nasce (em Rascunho,
 * com o título sugerido pelo nome do arquivo) quando o envio termina. Se falhar ou for cancelado, nenhuma aula é criada.
 */
export function FirstLessonUpload({ slug, onUploaded }: FirstLessonUploadProps) {
    const input = useRef<HTMLInputElement>(null)
    const { state, upload, cancel, isBusy } = useMultipartVideoUpload()

    async function pick(file: File) {
        try {
            const lesson = await upload({ cursoSlug: slug, file })
            if (lesson) onUploaded(lesson)
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível enviar o vídeo."))
        }
    }

    return (
        <section className="space-y-3 rounded-xl border border-dashed border-default bg-surface-raised p-4" aria-label="Vídeo da primeira aula">
            <h3 className="text-heading-small font-semibold text-default">Vídeo da primeira aula</h3>
            <p className="text-body text-subtle">Cada aula é um vídeo MP4 de até 500 MB. A duração e a capa saem do vídeo; depois você completa título, descrição e capítulos.</p>
            {isBusy ? (
                <div className="space-y-2" role="status" aria-live="polite">
                    <p className="text-body text-default">
                        {PHASE_TEXT[state.phase]} {state.phase === "uploading" ? `${state.progress}%` : ""}
                    </p>
                    <Progress value={state.progress} aria-label="Progresso do envio" />
                    <Button size="sm" onClick={cancel}>
                        Cancelar envio
                    </Button>
                </div>
            ) : (
                <Button appearance="primary" iconBefore="upload" onClick={() => input.current?.click()}>
                    Enviar o vídeo
                </Button>
            )}
            <input
                ref={input}
                type="file"
                accept="video/mp4"
                className="sr-only"
                tabIndex={-1}
                aria-label="Escolher o vídeo da primeira aula"
                onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ""
                    if (file) void pick(file)
                }}
            />
        </section>
    )
}
