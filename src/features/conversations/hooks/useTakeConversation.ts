"use client"

import { useMutation, useQueryClient, type InfiniteData, type QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { BolsaoCountDto, ConversationDetailDto, ConversationListResponse } from "../types"
import { conversationKeys, type ConversationListFilters } from "./useConversations"

type ListSnapshot = Array<[QueryKey, InfiniteData<ConversationListResponse> | undefined]>
type CountSnapshot = Array<[QueryKey, BolsaoCountDto | undefined]>

/** Tira a conversa das listas do Bolsão em cache (a saída é animada pela lista). */
export function removeFromBolsaoLists(data: InfiniteData<ConversationListResponse> | undefined, conversationId: string) {
    if (!data) return data
    return { ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.filter((item) => item.id !== conversationId) })) }
}

/**
 * Assumir/devolver (FR-037) com resposta otimista no cabeçalho: o responsável muda na hora e
 * volta em caso de falha (com toast). O evento "assumida"/"devolvida" chega pela linha do tempo.
 */
function useOwnershipMutation(action: "take" | "release") {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const { userId } = usePermissions()
    return useMutation({
        mutationFn: async ({ conversationId }: { conversationId: string; userName?: string | null }) => api.post(`/${slug}/conversations/${conversationId}/${action}`),
        onMutate: async ({ conversationId, userName }) => {
            const key = conversationKeys.detail(slug, conversationId)
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<ConversationDetailDto>(key)
            const fromBolsao = action === "take" && Boolean(previous?.bolsao)
            if (previous) {
                queryClient.setQueryData<ConversationDetailDto>(key, {
                    ...previous,
                    responsavelId: action === "take" ? userId : null,
                    responsavelNome: action === "take" ? (userName ?? previous.responsavelNome) : null,
                    ...(fromBolsao ? { bolsao: false, bolsaoMotivo: null } : {}),
                })
            }
            // Assumir do Bolsão: sai da lista do Bolsão e o contador diminui na hora.
            let lists: ListSnapshot = []
            let counts: CountSnapshot = []
            if (fromBolsao) {
                await queryClient.cancelQueries({ queryKey: conversationKeys.lists(slug) })
                lists = queryClient
                    .getQueriesData<InfiniteData<ConversationListResponse>>({ queryKey: conversationKeys.lists(slug) })
                    .filter(([listKey]) => (listKey[3] as ConversationListFilters | undefined)?.filtro === "bolsao")
                for (const [listKey, data] of lists) queryClient.setQueryData(listKey, removeFromBolsaoLists(data, conversationId))
                counts = queryClient.getQueriesData<BolsaoCountDto>({ queryKey: conversationKeys.bolsaoCounts(slug) })
                for (const [countKey, data] of counts) if (data) queryClient.setQueryData<BolsaoCountDto>(countKey, { ...data, total: Math.max(0, data.total - 1) })
            }
            return { key, previous, lists, counts }
        },
        onError: (error, _variables, context) => {
            // Reversão: a conversa volta à lista (entrada animada) e o responsável volta ao anterior.
            if (context?.previous) queryClient.setQueryData(context.key, context.previous)
            for (const [listKey, data] of context?.lists ?? []) queryClient.setQueryData(listKey, data)
            for (const [countKey, data] of context?.counts ?? []) queryClient.setQueryData(countKey, data)
            toast.error(apiErrorMessage(error, action === "take" ? "Não foi possível assumir a conversa" : "Não foi possível devolver a conversa"))
        },
        onSuccess: () => toast.success(action === "take" ? "Conversa assumida" : "Conversa devolvida para a fila"),
        onSettled: (_data, _error, { conversationId }) => {
            void queryClient.invalidateQueries({ queryKey: conversationKeys.detail(slug, conversationId) })
            void queryClient.invalidateQueries({ queryKey: conversationKeys.timeline(slug, conversationId) })
            void queryClient.invalidateQueries({ queryKey: conversationKeys.lists(slug) })
            void queryClient.invalidateQueries({ queryKey: conversationKeys.bolsaoCounts(slug) })
        },
    })
}

export const useTakeConversation = () => useOwnershipMutation("take")
export const useReleaseConversation = () => useOwnershipMutation("release")

/** Opt-out manual do cliente (permissão `conversations.opt_out`; confirmação explícita na UI). */
export function useManualOptOut() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ clientId }: { clientId: string; conversationId: string }) => api.post(`/${slug}/clients/${clientId}/opt-out`),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível registrar o opt-out")),
        onSuccess: (_data, { conversationId, clientId }) => {
            toast.success("Opt-out registrado. O envio de mensagens foi bloqueado.")
            void queryClient.invalidateQueries({ queryKey: conversationKeys.detail(slug, conversationId) })
            void queryClient.invalidateQueries({ queryKey: conversationKeys.timeline(slug, conversationId) })
            void queryClient.invalidateQueries({ queryKey: conversationKeys.lists(slug) })
            void queryClient.invalidateQueries({ queryKey: ["clients", slug, "detail", clientId] })
        },
    })
}
