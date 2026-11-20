"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorCode, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { SendMessageInput } from "../schemas"
import type { MessageDto, QuotedMessageDto } from "../types"
import { optimisticContent } from "../utils/optimistic"
import { patchMessage, removeMessage, TEMP_ID_PREFIX, upsertMessage, type TimelineCache } from "../utils/timeline"
import { conversationKeys } from "./useConversations"

/**
 * Envio com RESPOSTA OTIMISTA (FR-034): o balão nasce na hora com id temporário e status
 * `enviando`; a resposta do servidor o substitui (`enviada` ou `falha`). Em falha o balão fica
 * com "!" e "Reenviar", e um toast explica. `entregue`/`lida` nunca são simulados.
 */

export { inputFromMessage } from "../utils/optimistic"

let sequence = 0
export const newTempId = () => `${TEMP_ID_PREFIX}${Date.now().toString(36)}-${(sequence += 1)}`

export function optimisticMessage(id: string, input: SendMessageInput, extra: Partial<MessageDto> = {}): MessageDto {
    return {
        kind: "message",
        id,
        direcao: "saida",
        autor: "usuario",
        autorNome: null,
        status: "enviando",
        erro: null,
        botaoRespondidoId: null,
        canalMessageId: null,
        reacoes: [],
        citada: null,
        em: new Date().toISOString(),
        ...optimisticContent(input),
        ...extra,
    }
}

export function useTimelineCache(conversationId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = conversationKeys.timeline(slug, conversationId)
    return {
        slug,
        update: (updater: (cache: TimelineCache | undefined) => TimelineCache | undefined) => queryClient.setQueryData<TimelineCache>(key, updater),
        cancel: () => queryClient.cancelQueries({ queryKey: key }),
        settle: () => {
            void queryClient.invalidateQueries({ queryKey: conversationKeys.lists(slug) })
            void queryClient.invalidateQueries({ queryKey: conversationKeys.bolsaoCounts(slug) })
            void queryClient.invalidateQueries({ queryKey: conversationKeys.detail(slug, conversationId) })
        },
    }
}

export const failureToast = (message: MessageDto) => {
    if (message.status === "falha") toast.error(message.erro?.message ?? "A mensagem não foi enviada. Tente reenviar.")
}

/** POST do envio (usado também pelo fluxo de anexos, depois do upload). */
export async function postMessage(slug: string, conversationId: string, input: SendMessageInput): Promise<MessageDto> {
    return unwrapApi((await api.post<ApiResponse<MessageDto>>(`/${slug}/conversations/${conversationId}/messages`, input)).data)
}

export interface SendMessageVariables {
    input: SendMessageInput
    /** Balão otimista que falhou e está sendo reenviado (é substituído, não duplicado). */
    replaceId?: string
    /** Mensagem citada, para o balão otimista já mostrar a citação. */
    citada?: QuotedMessageDto | null
}

export function useSendMessage(conversationId: string) {
    const cache = useTimelineCache(conversationId)
    return useMutation({
        mutationFn: async ({ input }: SendMessageVariables) => postMessage(cache.slug, conversationId, input),
        onMutate: async ({ input, replaceId, citada }) => {
            await cache.cancel()
            const tempId = newTempId()
            cache.update((current) => upsertMessage(current, optimisticMessage(tempId, input, { citada: citada ?? null }), replaceId))
            return { tempId }
        },
        onSuccess: (message, _variables, context) => {
            cache.update((current) => upsertMessage(current, message, context?.tempId))
            failureToast(message)
            cache.settle()
        },
        onError: (error, _variables, context) => {
            const reason = apiErrorMessage(error, "A mensagem não foi enviada. Tente reenviar.")
            // Outra pessoa assumiu primeiro (Bolsão): a mensagem não sai; o balão some e a conversa
            // mostra o novo responsável.
            if (apiErrorCode(error) === "ALREADY_TAKEN") {
                if (context) cache.update((current) => removeMessage(current, context.tempId))
                toast.error(reason)
                cache.settle()
                return
            }
            if (context) cache.update((current) => patchMessage(current, context.tempId, { status: "falha", erro: { code: "ENVIO", message: reason, retryable: true } }))
            toast.error(reason)
        },
    })
}

/** Reenvio de mensagem que falhou no servidor (novo `idempotencyKey`, mesmo balão). */
export function useRetryMessage(conversationId: string) {
    const cache = useTimelineCache(conversationId)
    return useMutation({
        mutationFn: async (messageId: string) =>
            unwrapApi((await api.post<ApiResponse<MessageDto>>(`/${cache.slug}/conversations/${conversationId}/messages/${messageId}/retry`)).data),
        onMutate: async (messageId) => {
            await cache.cancel()
            cache.update((current) => patchMessage(current, messageId, { status: "enviando", erro: null }))
        },
        onSuccess: (message) => {
            cache.update((current) => upsertMessage(current, message))
            failureToast(message)
            cache.settle()
        },
        onError: (error, messageId) => {
            const reason = apiErrorMessage(error, "Não foi possível reenviar a mensagem.")
            cache.update((current) => patchMessage(current, messageId, { status: "falha", erro: { code: "ENVIO", message: reason, retryable: true } }))
            toast.error(reason)
        },
    })
}
