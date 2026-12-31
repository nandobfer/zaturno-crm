"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { PURCHASE_PROFILE_EVENT } from "@/features/clients/constants"
import { CUSTOM_FIELDS_EVENT } from "@/features/custom-fields/constants"
import { useReceiptOriginRealtime } from "@/features/marketing/hooks/useMetaLeadAds"
import { LEADS_BULK_EVENT } from "../constants"
import type { FunnelDto } from "../types"
import { applyConversationToFunnel, type ConversationCardUpdate } from "../utils/lead-card"
import { funnelKeys } from "./useFunnel"

const text = (value: unknown) => (typeof value === "string" ? value : null)

/**
 * Tempo real do funil: `lead-moved`, `lead-assigned`, `lead-created` e `lead-updated` chegam só
 * com ids (`leads-bulk-updated`, das ações em lote, só com a contagem); o quadro e a lista são refeitos (o `layout` reposiciona os cards com animação). O escopo
 * `carteira` não tem canal próprio: a nova consulta traz só o que o usuário pode ver.
 *
 * ZC-46: o card mostra dados do cliente e campos personalizados, então a edição do cliente e dos
 * contatos (`client-updated`), a sincronização da fonte (`clients-synced`) e a definição dos campos
 * (`custom-fields-updated`) também refazem o quadro. A conversa (`conversation-updated`) só atualiza a
 * última mensagem e a janela no cache, sem refazer a consulta.
 *
 * ZC-96: a origem vinda de um formulário da Meta chega só pelos canais dos recebimentos, a quem os alcança.
 */
export function useFunnelRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) })
    const onConversation = (payload: Record<string, unknown>) => {
        const conversationId = text(payload.conversationId)
        if (!conversationId) return
        const update: ConversationCardUpdate = {
            conversationId,
            clientId: text(payload.clientId),
            contactId: text(payload.contactId),
            ultimaMensagemEm: text(payload.ultimaMensagemEm),
            ...("janelaExpiraEm" in payload ? { janelaExpiraEm: text(payload.janelaExpiraEm) } : {}),
        }
        queryClient.setQueriesData<FunnelDto>({ queryKey: [...funnelKeys.all(slug), "board"] }, (current) => (current ? applyConversationToFunnel(current, update) : current))
    }
    useCompanyRealtime({
        "lead-moved": refresh,
        "lead-assigned": refresh,
        "lead-created": refresh,
        "lead-updated": refresh,
        [LEADS_BULK_EVENT]: refresh,
        [PURCHASE_PROFILE_EVENT]: refresh,
        "client-updated": refresh,
        "clients-synced": refresh,
        [CUSTOM_FIELDS_EVENT]: refresh,
        "conversation-updated": onConversation,
    })
    useReceiptOriginRealtime(refresh)
}
