"use client"

import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useClientContactMemorySource } from "../../hooks/useClientContactMemories"
import { AgentMemoriesSection } from "./AgentMemoriesSection"

/** "Memórias do agente" na ficha do lead/cliente: as dos contatos do cliente; some sem memórias. */
export function ClientAgentMemories({ clientId, className }: { clientId: string; className?: string }) {
    const { can } = usePermissions()
    const source = useClientContactMemorySource(clientId)
    return <AgentMemoriesSection source={source} canEdit={can("conversations.contact_memories")} hideWhenEmpty className={className} />
}
