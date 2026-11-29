"use client"

import { useMemo } from "react"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { AgentContactMemories } from "../memories/AgentContactMemories"

/**
 * "Memórias do agente" no painel do Atendimento quando o contato não está vinculado a um cliente (ZC-74): a mesma
 * lista das fichas, com as memórias do contato da conversa (diferentes das memórias do vendedor). Só o agente cria;
 * com `conversations.contact_memories`, a equipe arquiva e restaura.
 */
export function ContactMemoriesSection({ conversationId }: { conversationId: string }) {
    const slug = useCompanySlug()
    const source = useMemo(() => ({ kind: "conversa" as const, conversationId }), [conversationId])
    if (!slug || !conversationId) return null
    return <AgentContactMemories source={source} className="rounded-xl border p-4" />
}
