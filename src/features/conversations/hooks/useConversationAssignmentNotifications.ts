"use client"

import { useMemo } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { userChannel } from "@/lib/pusher/channel-names"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { CONVERSATION_ASSIGNED_EVENT, type ConversationAssignedPayload } from "../types"
import { conversationKeys } from "./useConversations"
import { openConversation } from "./useInboxHistory"

const str = (value: unknown) => (typeof value === "string" && value ? value : null)

export function parseAssignedPayload(payload: Record<string, unknown>): ConversationAssignedPayload | null {
    const companyId = str(payload.companyId)
    const conversationId = str(payload.conversationId)
    const paraUserId = str(payload.paraUserId)
    const porUserId = str(payload.porUserId)
    const acao = payload.acao === "atribuida" || payload.acao === "transferida" ? payload.acao : null
    if (!companyId || !conversationId || !paraUserId || !porUserId || !acao) return null
    return {
        companyId,
        conversationId,
        acao,
        paraUserId,
        porUserId,
        deUserId: str(payload.deUserId),
        deNome: str(payload.deNome),
        paraNome: str(payload.paraNome),
        porNome: str(payload.porNome),
        contatoNome: str(payload.contatoNome) ?? "o contato",
    }
}

/** Texto do aviso para quem recebe (`recebida`) ou para quem perde a conversa. */
export function assignmentToastText(event: ConversationAssignedPayload, me: string): { kind: "recebida" | "perdida"; text: string } | null {
    const por = event.porUserId === me ? "Você" : (event.porNome ?? "Um gestor")
    const verbo = event.acao === "transferida" ? "transferiu" : "atribuiu"
    if (event.paraUserId === me) {
        if (event.porUserId === me) return null
        return { kind: "recebida", text: `${por} ${verbo} a conversa com ${event.contatoNome} para você` }
    }
    if (event.deUserId === me) {
        if (event.porUserId === me) return null
        return { kind: "perdida", text: `${por} transferiu a conversa com ${event.contatoNome} para ${event.paraNome ?? "outro vendedor"}` }
    }
    return null
}

/**
 * Aviso de atribuição/transferência em QUALQUER tela da empresa aberta: o canal
 * pessoal `private-user-{id}` recebe o evento de quem ganha e de quem perde a conversa. Só reage a
 * eventos da empresa da rota; "Abrir" leva à conversa no Atendimento.
 */
export function useConversationAssignmentNotifications() {
    const slug = useCompanySlug()
    const router = useRouter()
    const queryClient = useQueryClient()
    const { data: me } = useCurrentUser()
    const companyId = me?.empresas.find((item) => item.slug === slug)?.id ?? null
    const myId = me?._id ?? null
    const channels = useMemo(() => (myId ? [userChannel(myId)] : []), [myId])

    useCompanyRealtime(
        {
            [CONVERSATION_ASSIGNED_EVENT]: (payload) => {
                const event = parseAssignedPayload(payload)
                if (!event || !myId || event.companyId !== companyId) return
                void queryClient.invalidateQueries({ queryKey: conversationKeys.lists(slug) })
                void queryClient.invalidateQueries({ queryKey: conversationKeys.detail(slug, event.conversationId) })
                const message = assignmentToastText(event, myId)
                if (!message) return
                if (message.kind === "recebida") {
                    toast.info(message.text, { action: { label: "Abrir", onClick: () => openConversation(router, slug, event.conversationId) } })
                } else {
                    toast(message.text)
                }
            },
        },
        channels,
    )
}
