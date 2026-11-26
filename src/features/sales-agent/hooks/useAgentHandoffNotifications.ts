"use client"

import { openConversation } from "@/features/conversations/hooks/useInboxHistory"
import { useMemo } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { userChannel } from "@/lib/pusher/channel-names"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { conversationKeys } from "@/features/conversations/hooks/useConversations"
import { AGENT_HANDOFF_EVENT, AGENT_QUOTE_EVENT } from "../constants"

/**
 * Avisos pessoais do Agente Vendedor ao vendedor da carteira (canal `private-user-{id}`), em
 * qualquer tela da empresa: "O agente passou {cliente} para você" e "O agente enviou a cotação
 * {código} para {cliente}", com "Abrir conversa".
 */
export function useAgentHandoffNotifications() {
    const slug = useCompanySlug()
    const router = useRouter()
    const queryClient = useQueryClient()
    const { data: me } = useCurrentUser()
    const companyId = me?.empresas.find((item) => item.slug === slug)?.id ?? null
    const myId = me?._id ?? null
    const channels = useMemo(() => (myId ? [userChannel(myId)] : []), [myId])
    useCompanyRealtime(
        {
            [AGENT_HANDOFF_EVENT]: (payload) => {
                if (payload.companyId !== companyId || typeof payload.conversationId !== "string") return
                const nome = typeof payload.contatoNome === "string" ? payload.contatoNome : "um cliente"
                const motivo = typeof payload.motivo === "string" ? ` · ${payload.motivo}` : ""
                void queryClient.invalidateQueries({ queryKey: conversationKeys.lists(slug) })
                toast.info(`O agente passou ${nome} para você${motivo}`, { action: { label: "Abrir conversa", onClick: () => openConversation(router, slug, payload.conversationId as string) } })
            },
            [AGENT_QUOTE_EVENT]: (payload) => {
                if (payload.companyId !== companyId || typeof payload.conversationId !== "string") return
                const nome = typeof payload.contatoNome === "string" ? payload.contatoNome : "um cliente"
                const codigo = typeof payload.codigo === "string" ? ` ${payload.codigo}` : ""
                toast.info(`O agente enviou a cotação${codigo} para ${nome}`, { action: { label: "Abrir conversa", onClick: () => openConversation(router, slug, payload.conversationId as string) } })
            },
        },
        channels,
    )
}
