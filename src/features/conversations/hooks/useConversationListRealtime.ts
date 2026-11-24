"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { conversationKeys } from "./useConversations"
import { WHATSAPP_NUMBER_EVENT } from "@/features/whatsapp/constants"

/**
 * Tempo real da LISTA: `conversation-updated`, `conversation-taken` e `conversation-released`
 * chegam só com ids (canais da empresa conforme o escopo); a lista e o detalhe afetado são
 * refeitos, assim como o contador do Bolsão (quem assume tira a conversa do Bolsão para todos).
 * O escopo `carteira` não tem canal próprio: a nova consulta traz só o permitido. Um número de WhatsApp ativado,
 * desativado, alterado ou removido (`whatsapp-number-updated`, ZC-37) refaz a lista e os detalhes: o selo e o bloqueio
 * do compositor mudam na hora.
 */
export function useConversationListRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = (payload: Record<string, unknown>) => {
        void queryClient.invalidateQueries({ queryKey: conversationKeys.lists(slug) })
        void queryClient.invalidateQueries({ queryKey: conversationKeys.bolsaoCounts(slug) })
        if (typeof payload.conversationId === "string") void queryClient.invalidateQueries({ queryKey: conversationKeys.detail(slug, payload.conversationId) })
    }
    useCompanyRealtime({
        "conversation-updated": refresh,
        "conversation-taken": refresh,
        "conversation-released": refresh,
        [WHATSAPP_NUMBER_EVENT]: () => void queryClient.invalidateQueries({ queryKey: conversationKeys.all(slug) }),
    })
}
