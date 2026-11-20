"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import axios from "axios"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { SendMessageInput } from "../schemas"
import type { QuotedMessageDto } from "../types"
import type { SendableMediaType } from "../utils/media-rules"
import { patchMessage, upsertMessage } from "../utils/timeline"
import { failureToast, newTempId, optimisticMessage, postMessage, useTimelineCache } from "./useSendMessage"

/**
 * Envio de anexos (EVO-07-R04): cada arquivo vira um balão otimista com a miniatura local e o
 * progresso; URL pré-assinada → PUT direto ao storage (sem o limite da Vercel) → envio pelo
 * canal WhatsApp. Falha no upload mantém o arquivo em memória para "Reenviar" sem escolher de novo.
 */

export interface AttachmentDraft {
    id: string
    file: File
    mediaType: SendableMediaType
    mimeType: string
    legenda?: string
    voz?: boolean
    duracaoSegundos?: number
}

export interface AttachmentOptions {
    responderA?: string
    citada?: QuotedMessageDto | null
}

interface UploadTarget {
    uploadUrl: string
    storageKey: string
    mimeType: string
    mediaType: SendableMediaType
}

const previewable = (type: SendableMediaType) => type === "image" || type === "video" || type === "sticker" || type === "audio"

export function useSendAttachments(conversationId: string) {
    const cache = useTimelineCache(conversationId)
    const pending = useRef(new Map<string, { draft: AttachmentDraft; options: AttachmentOptions; previewUrl?: string }>())
    const objectUrls = useRef<string[]>([])
    const [sending, setSending] = useState(0)

    useEffect(() => {
        const urls = objectUrls.current
        return () => urls.forEach((url) => URL.revokeObjectURL(url))
    }, [])

    const sendOne = useCallback(
        async (draft: AttachmentDraft, options: AttachmentOptions, replaceId?: string, reusePreview?: string) => {
            const tempId = newTempId()
            let previewUrl = reusePreview
            if (!previewUrl && previewable(draft.mediaType) && typeof URL.createObjectURL === "function") {
                previewUrl = URL.createObjectURL(draft.file)
                objectUrls.current.push(previewUrl)
            }
            const base = {
                tipo: "media" as const,
                storageKey: "",
                mediaType: draft.mediaType,
                mimeType: draft.mimeType,
                fileName: draft.file.name,
                fileSize: draft.file.size,
                legenda: draft.legenda,
                voz: draft.voz,
                duracaoSegundos: draft.duracaoSegundos,
                ...(options.responderA ? { responderA: options.responderA } : {}),
            }
            await cache.cancel()
            cache.update((current) => upsertMessage(current, optimisticMessage(tempId, base, { citada: options.citada ?? null, local: { previewUrl, progress: 0 } }), replaceId))
            pending.current.set(tempId, { draft, options, previewUrl })
            setSending((count) => count + 1)
            try {
                const target = unwrapApi(
                    (
                        await api.post<ApiResponse<UploadTarget>>(`/${cache.slug}/conversations/${conversationId}/messages/upload-url`, {
                            fileName: draft.file.name,
                            mimeType: draft.mimeType,
                            fileSize: draft.file.size,
                            mediaType: draft.mediaType,
                        })
                    ).data,
                )
                try {
                    await axios.put(target.uploadUrl, draft.file, {
                        headers: { "Content-Type": target.mimeType },
                        onUploadProgress: (event) => {
                            const progress = event.total ? Math.round((event.loaded / event.total) * 100) : null
                            cache.update((current) => patchMessage(current, tempId, { local: { previewUrl, progress } }))
                        },
                    })
                } catch {
                    throw new Error("Não foi possível enviar o arquivo ao storage. Verifique a conexão e tente novamente.")
                }
                const input: SendMessageInput = { ...base, storageKey: target.storageKey, mediaType: target.mediaType, mimeType: target.mimeType }
                // Já no storage: um novo "Reenviar" só repete o envio, sem subir o arquivo de novo.
                pending.current.delete(tempId)
                cache.update((current) => patchMessage(current, tempId, { ...optimisticMessage(tempId, input, { citada: options.citada ?? null }), local: { previewUrl, progress: null } }))
                const message = await postMessage(cache.slug, conversationId, input)
                cache.update((current) => upsertMessage(current, { ...message, local: { previewUrl } }, tempId))
                failureToast(message)
            } catch (error) {
                const reason = error instanceof Error && !axios.isAxiosError(error) ? error.message : apiErrorMessage(error, "O arquivo não foi enviado. Tente reenviar.")
                cache.update((current) => patchMessage(current, tempId, { status: "falha", erro: { code: "ENVIO", message: reason, retryable: true }, local: { previewUrl, progress: null } }))
                toast.error(reason)
            } finally {
                setSending((count) => count - 1)
                cache.settle()
            }
        },
        [cache, conversationId],
    )

    /** Envia os anexos na ordem (um balão por arquivo; a citação vai só no primeiro). */
    const send = useCallback(
        async (drafts: AttachmentDraft[], options: AttachmentOptions = {}) => {
            for (const [index, draft] of drafts.entries()) await sendOne(draft, index === 0 ? options : {})
        },
        [sendOne],
    )

    /** Reenvia um anexo cujo upload falhou. Devolve `false` se o arquivo já não está em memória. */
    const retry = useCallback(
        (tempId: string) => {
            const entry = pending.current.get(tempId)
            if (!entry) return false
            pending.current.delete(tempId)
            void sendOne(entry.draft, entry.options, tempId, entry.previewUrl)
            return true
        },
        [sendOne],
    )

    return { send, retry, sending: sending > 0 }
}
