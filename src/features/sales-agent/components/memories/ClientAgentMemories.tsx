"use client"

import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { AgentMemoryUniverseCard } from "@/features/engramind/components/AgentMemoryUniverseCard"
import { AGENT_MEMORIES_DESCRIPTION, AGENT_MEMORIES_TITLE } from "./agent-memories-copy"

/**
 * "Memórias do agente" na ficha do lead/cliente: o universo do Agente Vendedor com os canais de todos os contatos
 * do cliente; some sem memórias. Só o agente cria; com `conversations.contact_memories`, a equipe edita, fixa,
 * ativa/desativa, move entre os contatos e exclui.
 */
export function ClientAgentMemories({ clientId, className }: { clientId: string; className?: string }) {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    if (!slug || !clientId) return null
    return (
        <AgentMemoryUniverseCard
            scopeRef={{ area: "empresa", slug, scope: { kind: "cliente", clientId } }}
            agent="vendedor"
            title={AGENT_MEMORIES_TITLE}
            description={AGENT_MEMORIES_DESCRIPTION}
            variant="section"
            readOnly={!can("conversations.contact_memories")}
            hideWhenEmpty
            className={className}
        />
    )
}
