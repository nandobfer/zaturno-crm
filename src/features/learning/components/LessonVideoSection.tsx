"use client"

import { useRef, useState, type RefObject } from "react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Label, ErrorMessage } from "@/components/zaturno/field"
import { Progress } from "@/components/ui/progress"
import { apiErrorMessage } from "@/lib/api"
import { useMultipartVideoUpload } from "../hooks/useMultipartVideoUpload"
import type { LessonDto } from "../types"
import { formatMmss } from "../utils/chapters"
import { videoFileError } from "../utils/media-validation"

interface LessonVideoSectionProps {
    cursoSlug: string
    /** Aula gravada, ou `null` na "Nova aula" (o primeiro envio cria a aula). */
    lesson: LessonDto | null
    videoRef: RefObject<HTMLVideoElement | null>
    error?: string
    onUploaded: (lesson: LessonDto, replaced: boolean) => void
}

const PHASE_TEXT = { reading: "Lendo o vídeo…", uploading: "Enviando o vídeo…", finishing: "Finalizando…", idle: "" } as const

/** Vídeo da aula: enviar/trocar (multipart, com progresso e cancelamento), prévia, nome do arquivo e duração. */
export function LessonVideoSection({ cursoSlug, lesson, videoRef, error, onUploaded }: LessonVideoSectionProps) {
    const input = useRef<HTMLInputElement>(null)
    const { state, upload, cancel, isBusy } = useMultipartVideoUpload()
    const [fileError, setFileError] = useState<string>()
    const [pendingFile, setPendingFile] = useState<File | null>(null)
    const hasVideo = Boolean(lesson?.video)
    const viewers = lesson?.pessoasComProgresso ?? 0

    async function send(file: File, confirmaTroca: boolean) {
        try {
            const saved = await upload({ cursoSlug, aulaId: lesson?.id, file, confirmaTroca })
            if (saved) {
                toast.success(hasVideo ? "Vídeo trocado." : "Vídeo enviado.")
                onUploaded(saved, hasVideo)
            }
        } catch (err) {
            toast.error(apiErrorMessage(err, "Não foi possível enviar o vídeo."))
        }
    }

    function pick(file: File) {
        const invalid = videoFileError(file)
        setFileError(invalid ?? undefined)
        if (invalid) return
        if (hasVideo && viewers > 0) setPendingFile(file)
        else void send(file, false)
    }

    return (
        <section className="space-y-3" data-invalid={error ? "true" : undefined} aria-label="Vídeo da aula">
            <Label isRequired>Vídeo</Label>
            {lesson?.video && lesson.videoUrl && (
                <div className="space-y-2">
                    <video ref={videoRef} src={lesson.videoUrl} controls preload="metadata" className="aspect-video w-full rounded-lg bg-black" />
                    <p className="text-body text-subtle">
                        {lesson.video.nomeArquivo} · {formatMmss(lesson.video.duracaoSegundos)}
                    </p>
                </div>
            )}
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
                <Button iconBefore="upload" onClick={() => input.current?.click()}>
                    {hasVideo ? "Trocar o vídeo" : "Enviar o vídeo"}
                </Button>
            )}
            <p className="text-body text-subtle">MP4 de até 500 MB. A duração e a capa saem do vídeo.</p>
            {(fileError || error) && <ErrorMessage>{fileError ?? error}</ErrorMessage>}
            <input
                ref={input}
                type="file"
                accept="video/mp4"
                className="sr-only"
                tabIndex={-1}
                aria-label="Escolher o vídeo da aula"
                onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ""
                    if (file) pick(file)
                }}
            />
            <ConfirmDialog
                open={pendingFile !== null}
                onOpenChange={(open) => !open && setPendingFile(null)}
                title="Trocar o vídeo?"
                description={`${viewers} ${viewers === 1 ? "pessoa já assistiu" : "pessoas já assistiram"} esta aula. Quem concluiu continua com a aula concluída; quem estava no meio recomeça do início.`}
                confirmLabel="Trocar o vídeo"
                appearance="primary"
                onConfirm={() => {
                    const file = pendingFile
                    setPendingFile(null)
                    if (file) void send(file, true)
                }}
            />
        </section>
    )
}
