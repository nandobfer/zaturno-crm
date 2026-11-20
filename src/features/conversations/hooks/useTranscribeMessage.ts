"use client"

import { useMutation } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { MessageContent, TranscriptionStatus } from "@/lib/db/models/Message"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { MessageDto } from "../types"
import { patchMessage } from "../utils/timeline"
import { useTimelineCache } from "./useSendMessage"

/** Conteúdo com a transcrição trocada (puro, para o otimista e a reversão). */
export function withTranscription(content: MessageContent, transcricao: NonNullable<MessageContent["midia"]>["transcricao"]): MessageContent {
    if (!content.midia) return content
    return { ...content, midia: { ...content.midia, transcricao } }
}

/**
 * "Transcrever" e "Tentar de novo" no balão do áudio: mostra "Transcrevendo…" na hora (otimista)
 * e volta ao estado anterior, com toast, se o servidor recusar. O texto chega pelo tempo real.
 */
export function useTranscribeMessage(conversationId: string) {
    const cache = useTimelineCache(conversationId)
    const { update } = cache
    return useMutation({
        mutationFn: async (message: MessageDto) =>
            unwrapApi((await api.post<ApiResponse<{ status: TranscriptionStatus }>>(`/${cache.slug}/conversations/${conversationId}/messages/${message.id}/transcription`)).data),
        onMutate: async (message) => {
            await cache.cancel()
            update((current) => patchMessage(current, message.id, { conteudo: withTranscription(message.conteudo, { status: "pendente", tentativas: 0, origem: "manual" }) }))
            return { previous: message.conteudo }
        },
        onError: (error, message, context) => {
            update((current) => patchMessage(current, message.id, { conteudo: context?.previous ?? message.conteudo }))
            toast.error(apiErrorMessage(error, "Não foi possível transcrever o áudio."))
        },
    })
}
