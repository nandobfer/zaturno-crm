"use client"

import { useMemo } from "react"
import { useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { companyConversationChannel } from "@/lib/pusher/channel-names"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { conversationKeys } from "@/features/conversations/hooks/useConversations"
import type { ConversationDetailDto, ConversationListItemDto, ConversationListResponse } from "@/features/conversations/types"
import { AGENT_SESSION_EVENT, CONTACT_MEMORIES_EVENT } from "../constants"
import type { ConversationAgentDto } from "../types"

export const conversationAgentKeys = {
    agent: (slug: string, id: string) => ["conversations", slug, "agent", id] as const,
    memories: (slug: string, id: string) => ["conversations", slug, "contact-memories", id] as const,
}

/** Situação do Agente Vendedor na conversa aberta, em tempo real (canal da conversa). */
export function useConversationAgent(conversationId: string | null) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const { data: me } = useCurrentUser()
    const companyId = me?.empresas.find((item) => item.slug === slug)?.id ?? null
    const id = conversationId ?? ""
    const channels = useMemo(() => (companyId && conversationId ? [companyConversationChannel(companyId, conversationId)] : []), [companyId, conversationId])
    useCompanyRealtime(
        {
            [AGENT_SESSION_EVENT]: () => {
                void queryClient.invalidateQueries({ queryKey: conversationAgentKeys.agent(slug, id) })
                void queryClient.invalidateQueries({ queryKey: conversationKeys.detail(slug, id) })
            },
            [CONTACT_MEMORIES_EVENT]: () => void queryClient.invalidateQueries({ queryKey: conversationAgentKeys.memories(slug, id) }),
            "conversation-taken": () => void queryClient.invalidateQueries({ queryKey: conversationAgentKeys.agent(slug, id) }),
            "conversation-released": () => void queryClient.invalidateQueries({ queryKey: conversationAgentKeys.agent(slug, id) }),
        },
        channels,
    )
    return useQuery({
        queryKey: conversationAgentKeys.agent(slug, id),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ConversationAgentDto>>(`/${slug}/conversations/${id}/agent`)).data),
        enabled: Boolean(slug && conversationId),
        staleTime: 15_000,
    })
}

/** A conversa devolvida no cache: sem responsável e com o agente atendendo. */
function asReturned<T extends Pick<ConversationListItemDto, "responsavelId" | "responsavelNome" | "agente">>(item: T): T {
    return { ...item, responsavelId: null, responsavelNome: null, agente: "atendendo" }
}

/**
 * "Devolver ao agente": a conversa sai do responsável e fica na hora com o selo "Agente atendendo"
 * (resposta otimista no cabeçalho, na lista e no estado do agente; volta ao anterior se falhar). O
 * agente responde na próxima mensagem do cliente.
 */
export function useReturnToAgent(conversationId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<{ id: string }>>(`/${slug}/conversations/${conversationId}/agent-return`)).data),
        onMutate: async () => {
            const detailKey = conversationKeys.detail(slug, conversationId)
            const agentKey = conversationAgentKeys.agent(slug, conversationId)
            await Promise.all([queryClient.cancelQueries({ queryKey: detailKey }), queryClient.cancelQueries({ queryKey: agentKey }), queryClient.cancelQueries({ queryKey: conversationKeys.lists(slug) })])
            const detail = queryClient.getQueryData<ConversationDetailDto>(detailKey)
            const agent = queryClient.getQueryData<ConversationAgentDto>(agentKey)
            const lists = queryClient.getQueriesData<InfiniteData<ConversationListResponse>>({ queryKey: conversationKeys.lists(slug) })
            if (detail) queryClient.setQueryData<ConversationDetailDto>(detailKey, asReturned(detail))
            if (agent) queryClient.setQueryData<ConversationAgentDto>(agentKey, { ...agent, status: "atendendo", motivo: null, podeDevolver: false, podeVerDevolver: false })
            for (const [key, data] of lists) {
                if (data) queryClient.setQueryData(key, { ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map((item) => (item.id === conversationId ? asReturned(item) : item)) })) })
            }
            return { detailKey, detail, agentKey, agent, lists }
        },
        onError: (error, _variables, context) => {
            // Reversão: o responsável e o selo voltam ao que eram (a troca do selo é animada).
            if (context?.detail) queryClient.setQueryData(context.detailKey, context.detail)
            if (context?.agent) queryClient.setQueryData(context.agentKey, context.agent)
            for (const [key, data] of context?.lists ?? []) queryClient.setQueryData(key, data)
            toast.error(apiErrorMessage(error, "Não foi possível devolver a conversa ao agente."))
        },
        onSuccess: () => toast.success("Conversa devolvida ao agente"),
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: conversationKeys.detail(slug, conversationId) })
            void queryClient.invalidateQueries({ queryKey: conversationKeys.timeline(slug, conversationId) })
            void queryClient.invalidateQueries({ queryKey: conversationKeys.lists(slug) })
            void queryClient.invalidateQueries({ queryKey: conversationAgentKeys.agent(slug, conversationId) })
        },
    })
}
