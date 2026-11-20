"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { MemorySource } from "@/features/ai/hooks/useMemories"
import { CLIENT_CONTACT_MEMORIES_EVENT } from "../constants"

export const clientContactMemoryKeys = {
    list: (slug: string, clientId: string) => ["clients", slug, "contact-memories", clientId] as const,
}

/**
 * Fonte das memórias do agente na ficha do cliente (todos os contatos do cliente), atualizada em
 * tempo real quando o agente ou a equipe mudam alguma delas.
 */
export function useClientContactMemorySource(clientId: string): MemorySource {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const queryKey = clientContactMemoryKeys.list(slug, clientId)
    useCompanyRealtime({
        [CLIENT_CONTACT_MEMORIES_EVENT]: (payload) => {
            const changed = typeof payload.clientId === "string" ? payload.clientId : null
            if (!changed || changed === clientId) void queryClient.invalidateQueries({ queryKey })
        },
    })
    return { queryKey, basePath: `/${slug}/clients/${clientId}/contact-memories`, enabled: Boolean(slug && clientId) }
}
