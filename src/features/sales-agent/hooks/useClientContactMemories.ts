"use client"

import { useMemo } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime, type RealtimeHandlers } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { MemoryDto } from "@/features/ai/types"
import { CLIENT_CONTACT_MEMORIES_EVENT } from "../constants"

/**
 * Memórias do agente na ficha do cliente (ZC-74): as ativas e as arquivadas recentes dos contatos do cliente, pela
 * API da ficha. Arquivar e restaurar são OTIMISTAS (o item muda de lista na hora e volta, com toast, se falhar); o
 * tempo real (`client-contact-memories-updated` do mesmo cliente) relê as duas listas.
 */

export type ClientContactMemoryList = "ativas" | "arquivadas"
export type ClientContactMemoryAction = { type: "archive" | "restore"; memoryId: string }

/** Arquivadas exibidas na ficha (a API devolve as 5 mais recentes). */
const ARCHIVED_SHOWN = 5

export const clientContactMemoryKeys = {
    all: (slug: string, clientId: string) => ["client-contact-memories", slug, clientId] as const,
    list: (slug: string, clientId: string, list: ClientContactMemoryList) => ["client-contact-memories", slug, clientId, list] as const,
}

export function useClientContactMemories(clientId: string, list: ClientContactMemoryList) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: clientContactMemoryKeys.list(slug, clientId, list),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MemoryDto[]>>(`/${slug}/clients/${clientId}/contact-memories`, { params: list === "arquivadas" ? { arquivadas: 1 } : undefined })).data),
        enabled: Boolean(slug && clientId),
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

export function useClientContactMemoryMutation(clientId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const activeKey = clientContactMemoryKeys.list(slug, clientId, "ativas")
    const archivedKey = clientContactMemoryKeys.list(slug, clientId, "arquivadas")

    return useMutation({
        mutationFn: async (action: ClientContactMemoryAction) => {
            const base = `/${slug}/clients/${clientId}/contact-memories/${action.memoryId}`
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
        onSettled: () => queryClient.invalidateQueries({ queryKey: clientContactMemoryKeys.all(slug, clientId) }),
    })
}

/** Relê as memórias do agente da ficha quando o servidor avisa uma mudança nas do mesmo cliente. */
export function useClientContactMemoriesRealtime(clientId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const handlers = useMemo<RealtimeHandlers>(
        () => ({
            [CLIENT_CONTACT_MEMORIES_EVENT]: (payload) => {
                const changed = typeof payload.clientId === "string" ? payload.clientId : null
                if (!changed || changed === clientId) void queryClient.invalidateQueries({ queryKey: clientContactMemoryKeys.all(slug, clientId) })
            },
        }),
        [clientId, slug, queryClient],
    )
    useCompanyRealtime(handlers)
}
