"use client"

import { useMemo } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { companyConversationChannel } from "@/lib/pusher/channel-names"
import { useCompanyRealtime, type RealtimeHandlers } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { MemoryDto } from "@/features/ai/types"
import { CLIENT_CONTACT_MEMORIES_EVENT, CONTACT_MEMORIES_EVENT } from "../constants"

/**
 * Memórias do agente em lista (ZC-74): as ativas e as arquivadas recentes, pela origem — os contatos do cliente (fichas
 * e painel do Atendimento com cliente vinculado) ou o contato da conversa (painel do Atendimento sem vínculo).
 * Arquivar e restaurar são OTIMISTAS (o item muda de lista na hora e volta, com toast, se falhar); o tempo real
 * (`client-contact-memories-updated` do mesmo cliente ou `contact-memories-updated` no canal da conversa) relê as duas.
 */

export type ContactMemorySource = { kind: "cliente"; clientId: string } | { kind: "conversa"; conversationId: string }
export type ClientContactMemoryList = "ativas" | "arquivadas"
export type ClientContactMemoryAction = { type: "archive" | "restore"; memoryId: string }

/** Arquivadas exibidas na lista (a API devolve as 5 mais recentes). */
const ARCHIVED_SHOWN = 5

const sourceId = (source: ContactMemorySource) => (source.kind === "cliente" ? source.clientId : source.conversationId)

/** Caminho da API da origem (sem o prefixo `/api`). */
export function contactMemoriesPath(slug: string, source: ContactMemorySource): string {
    return source.kind === "cliente" ? `/${slug}/clients/${source.clientId}/contact-memories` : `/${slug}/conversations/${source.conversationId}/contact-memories`
}

export const contactMemoryKeys = {
    all: (slug: string, source: ContactMemorySource) => ["agent-contact-memories", slug, source.kind, sourceId(source)] as const,
    list: (slug: string, source: ContactMemorySource, list: ClientContactMemoryList) => ["agent-contact-memories", slug, source.kind, sourceId(source), list] as const,
}

export function useContactMemories(source: ContactMemorySource, list: ClientContactMemoryList) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: contactMemoryKeys.list(slug, source, list),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MemoryDto[]>>(contactMemoriesPath(slug, source), { params: list === "arquivadas" ? { arquivadas: 1 } : undefined })).data),
        enabled: Boolean(slug && sourceId(source)),
    })
}

/** Move o item entre as listas: arquivar tira das ativas e põe no topo das arquivadas; restaurar faz o inverso. */
export function applyContactMemoryAction(ativas: MemoryDto[], arquivadas: MemoryDto[], action: ClientContactMemoryAction): { ativas: MemoryDto[]; arquivadas: MemoryDto[] } {
    const from = action.type === "archive" ? ativas : arquivadas
    const memory = from.find((item) => item.id === action.memoryId)
    if (!memory) return { ativas, arquivadas }
    if (action.type === "archive") return { ativas: ativas.filter((item) => item.id !== memory.id), arquivadas: [memory, ...arquivadas].slice(0, ARCHIVED_SHOWN) }
    return { ativas: [...ativas, memory], arquivadas: arquivadas.filter((item) => item.id !== memory.id) }
}

export function useContactMemoryMutation(source: ContactMemorySource) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const activeKey = contactMemoryKeys.list(slug, source, "ativas")
    const archivedKey = contactMemoryKeys.list(slug, source, "arquivadas")

    return useMutation({
        mutationFn: async (action: ClientContactMemoryAction) => {
            const base = `${contactMemoriesPath(slug, source)}/${action.memoryId}`
            if (action.type === "archive") await api.delete(base)
            else await api.post(`${base}/restore`)
        },
        onMutate: async (action) => {
            await Promise.all([queryClient.cancelQueries({ queryKey: activeKey }), queryClient.cancelQueries({ queryKey: archivedKey })])
            const previous = { ativas: queryClient.getQueryData<MemoryDto[]>(activeKey), arquivadas: queryClient.getQueryData<MemoryDto[]>(archivedKey) }
            const next = applyContactMemoryAction(previous.ativas ?? [], previous.arquivadas ?? [], action)
            if (previous.ativas) queryClient.setQueryData(activeKey, next.ativas)
            queryClient.setQueryData(archivedKey, next.arquivadas)
            return { previous }
        },
        onError: (error, _action, context) => {
            if (context?.previous.ativas) queryClient.setQueryData(activeKey, context.previous.ativas)
            queryClient.setQueryData(archivedKey, context?.previous.arquivadas)
            toast.error(apiErrorMessage(error, "Não foi possível salvar a memória"))
        },
        onSettled: () => queryClient.invalidateQueries({ queryKey: contactMemoryKeys.all(slug, source) }),
    })
}

/**
 * Relê a lista quando o servidor avisa uma mudança na origem: o evento da empresa do mesmo cliente ou o evento no canal
 * privado da conversa (o mesmo que o universo assinava).
 */
export function useContactMemoriesRealtime(source: ContactMemorySource) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const { data: me } = useCurrentUser()
    const companyId = me?.empresas.find((item) => item.slug === slug)?.id ?? null
    const kind = source.kind
    const id = sourceId(source)
    const handlers = useMemo((): RealtimeHandlers => {
        const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["agent-contact-memories", slug, kind, id] })
        if (kind === "conversa") return { [CONTACT_MEMORIES_EVENT]: invalidate }
        return {
            [CLIENT_CONTACT_MEMORIES_EVENT]: (payload) => {
                const changed = typeof payload.clientId === "string" ? payload.clientId : null
                if (!changed || changed === id) invalidate()
            },
        }
    }, [kind, id, slug, queryClient])
    const conversationChannels = useMemo(() => (kind === "conversa" ? (companyId ? [companyConversationChannel(companyId, id)] : []) : undefined), [kind, id, companyId])
    useCompanyRealtime(handlers, conversationChannels)
}
