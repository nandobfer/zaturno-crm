"use client"

import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { AgentMemoryUniverseCard } from "@/features/engramind/components/AgentMemoryUniverseCard"
import { AGENT_MEMORIES_DESCRIPTION, AGENT_MEMORIES_MESSAGES, AGENT_MEMORIES_TITLE } from "../memories/agent-memories-copy"

/**
 * "Memórias do agente" no painel do Atendimento: o universo do Agente Vendedor no canal do contato da conversa
 * (diferentes das memórias do vendedor). Só o agente cria; com `conversations.contact_memories`, a equipe edita,
 * fixa, ativa/desativa e exclui.
 */
export function ContactMemoriesSection({ conversationId }: { conversationId: string }) {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    if (!slug) return null
    return (
        <AgentMemoryUniverseCard
            scopeRef={{ area: "empresa", slug, scope: { kind: "conversa", conversationId } }}
            agent="vendedor"
            title={AGENT_MEMORIES_TITLE}
            description={AGENT_MEMORIES_DESCRIPTION}
            variant="section"
            readOnly={!can("conversations.contact_memories")}
            messages={AGENT_MEMORIES_MESSAGES}
            className="rounded-xl border p-4"
        />
    )
}
