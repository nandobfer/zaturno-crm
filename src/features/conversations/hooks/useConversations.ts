"use client"

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { isPusherClientAvailable } from "@/lib/pusher/client"
import type { CONVERSATION_FILTERS } from "../schemas"
import type { ConversationDetailDto, ConversationListResponse } from "../types"

/** Consultas do atendimento: lista por cursor, detalhe da conversa e leitura. */

export type ConversationFilter = (typeof CONVERSATION_FILTERS)[number]

export interface ConversationListFilters {
    busca: string
    filtro: ConversationFilter
    filial: string[]
    responsavel: string[]
    /** Números de WhatsApp da conversa (ZC-37); `sem` = conversas sem número. */
    numero: string[]
    /** "Com o agente" (Agente Vendedor); vazio = sem o filtro. */
    agente: "" | "atendendo" | "passadas" | "todas"
    /** "Minhas" (`1`): só as conversas em que a pessoa é a responsável; vazio = sem o filtro. */
    minhas: "" | "1"
    /** Cidades do cliente no Bolsão (issue #245); só valem com o chip Bolsão. */
    cidade: string[]
}

export const DEFAULT_CONVERSATION_FILTERS: ConversationListFilters = { busca: "", filtro: "todas", filial: [], responsavel: [], numero: [], agente: "", minhas: "", cidade: [] }

/** Cidades enviadas à API: só com o chip Bolsão. */
export const bolsaoCitiesParam = (filters: Pick<ConversationListFilters, "filtro" | "cidade">) => (filters.filtro === "bolsao" && filters.cidade.length ? filters.cidade.join(",") : undefined)

export const conversationKeys = {
    all: (slug: string) => ["conversations", slug] as const,
    lists: (slug: string) => ["conversations", slug, "list"] as const,
    bolsaoCounts: (slug: string) => ["conversations", slug, "bolsao-count"] as const,
    bolsaoCount: (slug: string, filial: string[], cidade: string[] = []) => ["conversations", slug, "bolsao-count", filial, cidade] as const,
    list: (slug: string, filters: ConversationListFilters) => ["conversations", slug, "list", filters] as const,
    detail: (slug: string, id: string) => ["conversations", slug, "detail", id] as const,
    timeline: (slug: string, id: string) => ["conversations", slug, "timeline", id] as const,
}

/** Sem Pusher, a tela se atualiza por consulta periódica (30 s). */
export const POLL_WITHOUT_REALTIME_MS = 30_000
export const pollInterval = () => (isPusherClientAvailable() ? false : POLL_WITHOUT_REALTIME_MS)

export function useConversations(filters: ConversationListFilters) {
    const slug = useCompanySlug()
    return useInfiniteQuery({
        queryKey: conversationKeys.list(slug, filters),
        initialPageParam: undefined as string | undefined,
        queryFn: async ({ pageParam }) =>
            unwrapApi(
                (
                    await api.get<ApiResponse<ConversationListResponse>>(`/${slug}/conversations`, {
                        params: {
                            busca: filters.busca || undefined,
                            filtro: filters.filtro === "todas" ? undefined : filters.filtro,
                            filial: filters.filial.length ? filters.filial.join(",") : undefined,
                            responsavel: filters.responsavel.length ? filters.responsavel.join(",") : undefined,
                            numero: filters.numero.length ? filters.numero.join(",") : undefined,
                            agente: filters.agente || undefined,
                            minhas: filters.minhas || undefined,
                            cidade: bolsaoCitiesParam(filters),
                            cursor: pageParam,
                            limit: 40,
                        },
                    })
                ).data,
            ),
        getNextPageParam: (last) => last.nextCursor ?? undefined,
        placeholderData: keepPreviousData,
        refetchInterval: pollInterval,
        enabled: Boolean(slug),
    })
}

export function useConversation(id: string | null) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: conversationKeys.detail(slug, id ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ConversationDetailDto>>(`/${slug}/conversations/${id}`)).data),
        enabled: Boolean(slug && id),
        refetchInterval: pollInterval,
    })
}

/** Zera as não lidas ao abrir a conversa (o servidor só zera para quem é responsável). */
export function useMarkConversationRead() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => api.post(`/${slug}/conversations/${id}/read`),
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: conversationKeys.lists(slug) }),
    })
}
