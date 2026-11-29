"use client"

import { useMemo } from "react"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { AgentContactMemories } from "./AgentContactMemories"

/**
 * "Memórias do agente" na ficha do lead/cliente e no painel do cliente do Atendimento (ZC-74): lista das memórias do
 * Agente Vendedor em todos os contatos do cliente (`AgentContactMemories`).
 */
export function ClientAgentMemories({ clientId, className }: { clientId: string; className?: string }) {
    const slug = useCompanySlug()
    const source = useMemo(() => ({ kind: "cliente" as const, clientId }), [clientId])
    if (!slug || !clientId) return null
    return <AgentContactMemories source={source} className={className} />
}
