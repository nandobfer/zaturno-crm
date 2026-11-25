"use client"

import { useMemo } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { companyConversationChannel } from "@/lib/pusher/channel-names"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import type { MessageStatus } from "@/lib/db/models/Message"
import { patchMessage, type TimelineCache } from "../utils/timeline"
import { CONVERSATION_RESET_EVENT } from "../types"
import { conversationKeys } from "./useConversations"

/**
 * Tempo real da conversa ABERTA (`private-company-{id}-conversation-{conversationId}`):
 * `message-status` atualiza o balão na hora; `message-created`, `message-updated` (mídia e
 * reações) e posse refazem a linha do tempo,
 * que é mesclada por id (sem duplicar o balão otimista nem mensagens ao reconectar).
 */
export function useConversationRealtime(conversationId: string | null) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const { data: me } = useCurrentUser()
    const companyId = me?.empresas.find((item) => item.slug === slug)?.id ?? null
    const channels = useMemo(() => (companyId && conversationId ? [companyConversationChannel(companyId, conversationId)] : []), [companyId, conversationId])

    const id = conversationId ?? ""
    const refetchTimeline = () => void queryClient.invalidateQueries({ queryKey: conversationKeys.timeline(slug, id) })
    const refetchDetail = () => {
        refetchTimeline()
        void queryClient.invalidateQueries({ queryKey: conversationKeys.detail(slug, id) })
    }

    useCompanyRealtime(
        {
            "message-created": refetchTimeline,
            // Arquivo recebido disponível/expirado ou reação: refaz a página (mesclada por id).
            "message-updated": refetchTimeline,
            "message-status": (payload) => {
                if (typeof payload.messageId !== "string" || typeof payload.status !== "string") return refetchTimeline()
                queryClient.setQueryData<TimelineCache>(conversationKeys.timeline(slug, id), (current) =>
                    patchMessage(current, payload.messageId as string, { status: payload.status as MessageStatus }),
                )
                if (payload.status === "falha") refetchTimeline()
            },
            // Reset do atendimento (ZC-42): a mescla por id manteria os balões apagados, então o cache sai inteiro.
            [CONVERSATION_RESET_EVENT]: () => {
                void queryClient.resetQueries({ queryKey: conversationKeys.timeline(slug, id) })
                void queryClient.invalidateQueries({ queryKey: conversationKeys.detail(slug, id) })
            },
            "conversation-taken": refetchDetail,
            "conversation-released": refetchDetail,
        },
        channels,
    )
}
