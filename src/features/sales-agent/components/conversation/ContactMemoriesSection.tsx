"use client"

import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { conversationAgentKeys } from "../../hooks/useConversationAgent"
import { AgentMemoriesSection } from "../memories/AgentMemoriesSection"

/**
 * "Memórias do agente" no painel do Atendimento: as do contato da conversa (diferentes das memórias
 * do vendedor). Só o agente cria; com `conversations.contact_memories`, a equipe edita e exclui.
 */
export function ContactMemoriesSection({ conversationId }: { conversationId: string }) {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    return (
        <AgentMemoriesSection
            source={{ queryKey: conversationAgentKeys.memories(slug, conversationId), basePath: `/${slug}/conversations/${conversationId}/contact-memories` }}
            canEdit={can("conversations.contact_memories")}
            className="rounded-xl border p-4"
        />
    )
}
