"use client"

import { useCallback, useEffect, useMemo, useRef } from "react"
import type { QueryClient } from "@tanstack/react-query"
import { integrationChannel, companyConversationChannel } from "@/lib/pusher/channel-names"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { useCompanyRealtime, type RealtimeHandlers } from "@/lib/pusher/useCompanyRealtime"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { AI_MEMORIES_UPDATED_EVENT } from "@/features/ai/constants"
import { CLIENT_CONTACT_MEMORIES_EVENT, CONTACT_MEMORIES_EVENT, SALES_AGENT_MEMORIES_EVENT } from "@/features/sales-agent/constants"
import type { AdminMemoryScope, AgentMemoryScopeRef, CompanyMemoryScope } from "../display/agent-memory-scope"

/**
 * Tempo real dos universos de memórias (ZC-36): o servidor já publica no Pusher, em canais privados, a cada mudança
 * das memórias (tela, agente ou webhook do Engramind). Aqui o universo escuta o evento do próprio escopo e invalida,
 * no `QueryClient` do escopo, as áreas da lib (memórias, canais) e as similares — a lib relê e anima a mudança.
 */

export const AGENT_MEMORY_REALTIME_KEYS = [["engramind", "memories"], ["engramind", "channels"], ["engramind", "related-memories"]] as const

function useInvalidateUniverse(queryClient: QueryClient) {
    return useCallback(() => {
        for (const queryKey of AGENT_MEMORY_REALTIME_KEYS) void queryClient.invalidateQueries({ queryKey: [...queryKey] })
    }, [queryClient])
}

/** `escopo` publicado no canal da integração `ai` para cada universo da administração. */
export function adminEventScope(scope: AdminMemoryScope): string {
    return scope.kind === "vendedor" ? "global" : scope.kind
}

function AdminRealtime({ scope, queryClient }: { scope: AdminMemoryScope; queryClient: QueryClient }) {
    const invalidate = useInvalidateUniverse(queryClient)
    const escopo = adminEventScope(scope)
    useEffect(() => {
        if (!isPusherClientAvailable()) return
        const name = integrationChannel("ai")
        const channel = acquireChannel(name)
        const onMemories = (payload: { escopo?: string } | undefined) => {
            if (!payload?.escopo || payload.escopo === escopo) invalidate()
        }
        channel.bind(AI_MEMORIES_UPDATED_EVENT, onMemories)
        return () => {
            channel.unbind(AI_MEMORIES_UPDATED_EVENT, onMemories)
            releaseChannel(name)
        }
    }, [escopo, invalidate])
    return null
}

function CompanyRealtime({ slug, scope, queryClient }: { slug: string; scope: CompanyMemoryScope; queryClient: QueryClient }) {
    const invalidate = useInvalidateUniverse(queryClient)
    const { data: me } = useCurrentUser()
    const companyId = me?.empresas.find((item) => item.slug === slug)?.id ?? null
    const scopeRef = useRef(scope)
    useEffect(() => {
        scopeRef.current = scope
    })
    const handlers = useMemo(() => {
        const result: RealtimeHandlers = {}
        if (scope.kind === "empresa") result[SALES_AGENT_MEMORIES_EVENT] = () => invalidate()
        else if (scope.kind === "cliente")
            result[CLIENT_CONTACT_MEMORIES_EVENT] = (payload) => {
                const current = scopeRef.current
                const changed = typeof payload.clientId === "string" ? payload.clientId : null
                if (current.kind === "cliente" && (!changed || changed === current.clientId)) invalidate()
            }
        else result[CONTACT_MEMORIES_EVENT] = () => invalidate()
        return result
    }, [scope.kind, invalidate])
    const conversationChannels = useMemo(() => (scope.kind === "conversa" ? (companyId ? [companyConversationChannel(companyId, scope.conversationId)] : []) : undefined), [scope, companyId])
    useCompanyRealtime(handlers, conversationChannels)
    return null
}

/** Assina o evento do escopo e invalida o `QueryClient` do universo. */
export function AgentMemoryRealtime({ scopeRef, queryClient }: { scopeRef: AgentMemoryScopeRef; queryClient: QueryClient }) {
    return scopeRef.area === "admin" ? <AdminRealtime scope={scopeRef.scope} queryClient={queryClient} /> : <CompanyRealtime slug={scopeRef.slug} scope={scopeRef.scope} queryClient={queryClient} />
}
