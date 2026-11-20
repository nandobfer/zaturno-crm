"use client"

import { useMutation } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { MessageDto, ReactionDto } from "../types"
import { flattenTimeline, patchMessage, upsertMessage } from "../utils/timeline"
import { useTimelineCache } from "./useSendMessage"

/** Troca (ou remove, com `""`) a reação do usuário na lista de reações — pura, para o otimista. */
export function applyOwnReaction(reactions: readonly ReactionDto[], userId: string, emoji: string, autorNome: string | null = null): ReactionDto[] {
    const others = reactions.filter((reaction) => !(reaction.autor === "usuario" && reaction.userId === userId))
    return emoji ? [...others, { autor: "usuario", userId, autorNome, emoji }] : others
}

/** Reação do atendente com resposta otimista e reversão (toast) se o WhatsApp recusar. */
export function useReactToMessage(conversationId: string, userId: string | null) {
    const cache = useTimelineCache(conversationId)
    const { update } = cache
    return useMutation({
        mutationFn: async ({ message, emoji }: { message: MessageDto; emoji: string }) =>
            unwrapApi((await api.post<ApiResponse<MessageDto>>(`/${cache.slug}/conversations/${conversationId}/messages/${message.id}/reaction`, { emoji })).data),
        onMutate: async ({ message, emoji }) => {
            await cache.cancel()
            let previous: ReactionDto[] = message.reacoes
            update((current) => {
                const found = flattenTimeline(current?.pages).find((item) => item.kind === "message" && item.id === message.id) as MessageDto | undefined
                previous = found?.reacoes ?? message.reacoes
                return patchMessage(current, message.id, { reacoes: applyOwnReaction(previous, userId ?? "", emoji) })
            })
            return { previous }
        },
        onSuccess: (message) => update((current) => upsertMessage(current, message)),
        onError: (error, { message }, context) => {
            update((current) => patchMessage(current, message.id, { reacoes: context?.previous ?? message.reacoes }))
            toast.error(apiErrorMessage(error, "Não foi possível enviar a reação."))
        },
    })
}
