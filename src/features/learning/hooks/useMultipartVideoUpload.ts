"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { LessonDto } from "../types"
import { videoFileError } from "../utils/media-validation"
import { putBlob, UploadAbortedError } from "../utils/upload"
import { readVideoMetadata } from "../utils/video-metadata"
import { learningApi } from "./learning-api"

export type VideoUploadPhase = "idle" | "reading" | "uploading" | "finishing"

export interface VideoUploadState {
    phase: VideoUploadPhase
    /** 0 a 100. */
    progress: number
}

export interface VideoUploadInput {
    cursoSlug: string
    /** Aula existente (troca do vídeo) ou o id de uma aula que ainda não existe. */
    aulaId?: string
    file: File
    confirmaTroca?: boolean
}

const PARALLEL_PARTS = 3
const PART_ATTEMPTS = 3

/**
 * Envio do vídeo da aula em partes (multipart S3), direto do navegador para o storage. Duração e quadro saem do
 * vídeo no navegador. Cancelar (ou fechar a tela) aborta o envio no servidor: nenhuma aula é criada.
 * Resolve com a aula gravada, ou `null` quando o envio foi cancelado.
 */
export function useMultipartVideoUpload() {
    const [state, setState] = useState<VideoUploadState>({ phase: "idle", progress: 0 })
    const controller = useRef<AbortController | null>(null)
    const pending = useRef<{ key: string; uploadId: string; frameKey: string } | null>(null)

    const abortRemote = useCallback(() => {
        const current = pending.current
        pending.current = null
        if (current) void learningApi.videoAbort(current.key, current.uploadId, current.frameKey).catch(() => undefined)
    }, [])

    const cancel = useCallback(() => {
        controller.current?.abort()
        abortRemote()
    }, [abortRemote])

    // Fechar a tela no meio do envio libera as partes já enviadas.
    useEffect(() => cancel, [cancel])

    const upload = useCallback(
        async ({ cursoSlug, aulaId, file, confirmaTroca }: VideoUploadInput): Promise<LessonDto | null> => {
            const invalid = videoFileError(file)
            if (invalid) throw new Error(invalid)
            const abort = new AbortController()
            controller.current = abort
            try {
                setState({ phase: "reading", progress: 0 })
                const meta = await readVideoMetadata(file)
                const started = await learningApi.videoStart({ cursoSlug, aulaId, nomeArquivo: file.name, tamanho: file.size, confirmaTroca })
                pending.current = { key: started.key, uploadId: started.uploadId, frameKey: started.frameKey }

                let quadroKey: string | undefined
                if (meta.quadro) {
                    try {
                        await putBlob(started.frameUploadUrl, meta.quadro, { contentType: "image/jpeg", signal: abort.signal })
                        quadroKey = started.frameKey
                    } catch (error) {
                        if (error instanceof UploadAbortedError) throw error
                    }
                }

                setState({ phase: "uploading", progress: 0 })
                const loaded = new Map<number, number>()
                const report = () => setState({ phase: "uploading", progress: Math.min(99, Math.round(([...loaded.values()].reduce((sum, v) => sum + v, 0) / file.size) * 100)) })
                const parts: Array<{ partNumber: number; etag: string }> = []
                const numbers = Array.from({ length: started.totalParts }, (_, index) => index + 1)

                async function sendPart(partNumber: number, url: string) {
                    const blob = file.slice((partNumber - 1) * started.partSize, Math.min(file.size, partNumber * started.partSize))
                    for (let attempt = 1; ; attempt += 1) {
                        try {
                            const etag = await putBlob(url, blob, {
                                signal: abort.signal,
                                onProgress: (done) => {
                                    loaded.set(partNumber, done)
                                    report()
                                },
                            })
                            if (!etag) throw new Error("O storage não devolveu o ETag da parte. Libere o cabeçalho ETag no CORS do bucket.")
                            loaded.set(partNumber, blob.size)
                            parts.push({ partNumber, etag })
                            return
                        } catch (error) {
                            if (error instanceof UploadAbortedError || attempt >= PART_ATTEMPTS) throw error
                            loaded.set(partNumber, 0)
                        }
                    }
                }

                for (let i = 0; i < numbers.length; i += PARALLEL_PARTS * 2) {
                    const batch = numbers.slice(i, i + PARALLEL_PARTS * 2)
                    const { urls } = await learningApi.videoParts(started.key, started.uploadId, batch)
                    const queue = [...urls]
                    await Promise.all(
                        Array.from({ length: PARALLEL_PARTS }, async () => {
                            for (let item = queue.shift(); item; item = queue.shift()) await sendPart(item.partNumber, item.url)
                        }),
                    )
                }

                setState({ phase: "finishing", progress: 100 })
                const lesson = await learningApi.videoComplete({
                    cursoSlug,
                    aulaId: started.aulaId,
                    key: started.key,
                    uploadId: started.uploadId,
                    parts,
                    nomeArquivo: file.name,
                    duracaoSegundos: meta.duracaoSegundos,
                    quadroKey,
                })
                pending.current = null
                return lesson
            } catch (error) {
                abortRemote()
                if (error instanceof UploadAbortedError) return null
                throw error
            } finally {
                controller.current = null
                setState({ phase: "idle", progress: 0 })
            }
        },
        [abortRemote],
    )

    return { state, upload, cancel, isBusy: state.phase !== "idle" }
}
