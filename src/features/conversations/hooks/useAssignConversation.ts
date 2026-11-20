"use client"

import { useState } from "react"
import { useMutation, useQueryClient, type InfiniteData, type QueryClient, type QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorCode, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { ASSIGN_BATCH_MAX } from "../schemas"
import type { AssignResultDto, BolsaoCountDto, BulkAssignResultDto, ConversationDetailDto, ConversationListResponse } from "../types"
import { applyOwnerToList, bulkAssignSummary, chunk, countBolsaoIn, mergeBulkResults, withOwner, type NewOwner } from "../utils/assignment-cache"
import { conversationKeys, type ConversationListFilters } from "./useConversations"
import { assignableSellerKeys } from "./useAssignableSellers"

/**
 * Atribuir/transferir (GO-DEV-710) com resposta OTIMISTA: o responsável muda na hora no detalhe e
 * nas listas (a conversa sai do Bolsão com animação) e volta ao anterior em caso de falha, com toast.
 */

type ListSnapshot = Array<[QueryKey, InfiniteData<ConversationListResponse> | undefined]>
type CountSnapshot = Array<[QueryKey, BolsaoCountDto | undefined]>
type DetailSnapshot = Array<[QueryKey, ConversationDetailDto | undefined]>

interface Snapshot {
    lists: ListSnapshot
    counts: CountSnapshot
    details: DetailSnapshot
}

async function applyOptimistic(queryClient: QueryClient, slug: string, ids: ReadonlySet<string>, owner: NewOwner): Promise<Snapshot> {
    await Promise.all([
        queryClient.cancelQueries({ queryKey: conversationKeys.lists(slug) }),
        queryClient.cancelQueries({ queryKey: conversationKeys.bolsaoCounts(slug) }),
        ...[...ids].map((id) => queryClient.cancelQueries({ queryKey: conversationKeys.detail(slug, id) })),
    ])
    const lists = queryClient.getQueriesData<InfiniteData<ConversationListResponse>>({ queryKey: conversationKeys.lists(slug) })
    // Conta o Bolsão numa lista só (as listas se repetem por filtro).
    const leavingBolsao = lists.reduce((max, [, data]) => Math.max(max, countBolsaoIn(data, ids)), 0)
    for (const [key, data] of lists) queryClient.setQueryData(key, applyOwnerToList(data, key[3] as ConversationListFilters | undefined, ids, owner))
    const counts = queryClient.getQueriesData<BolsaoCountDto>({ queryKey: conversationKeys.bolsaoCounts(slug) })
    if (leavingBolsao) for (const [key, data] of counts) if (data) queryClient.setQueryData<BolsaoCountDto>(key, { ...data, total: Math.max(0, data.total - leavingBolsao) })
    const details: DetailSnapshot = []
    for (const id of ids) {
        const key = conversationKeys.detail(slug, id)
        const previous = queryClient.getQueryData<ConversationDetailDto>(key)
        if (!previous) continue
        details.push([key, previous])
        queryClient.setQueryData<ConversationDetailDto>(key, withOwner(previous, owner))
    }
    return { lists, counts, details }
}

function restore(queryClient: QueryClient, snapshot: Snapshot | undefined) {
    for (const [key, data] of snapshot?.lists ?? []) queryClient.setQueryData(key, data)
    for (const [key, data] of snapshot?.counts ?? []) queryClient.setQueryData(key, data)
    for (const [key, data] of snapshot?.details ?? []) queryClient.setQueryData(key, data)
}

function refresh(queryClient: QueryClient, slug: string, ids: readonly string[]) {
    void queryClient.invalidateQueries({ queryKey: conversationKeys.lists(slug) })
    void queryClient.invalidateQueries({ queryKey: conversationKeys.bolsaoCounts(slug) })
    for (const id of ids) {
        void queryClient.invalidateQueries({ queryKey: conversationKeys.detail(slug, id) })
        void queryClient.invalidateQueries({ queryKey: conversationKeys.timeline(slug, id) })
    }
}

export interface AssignVariables {
    conversationId: string
    responsavelId: string
    responsavelNome: string | null
}

export function useAssignConversation() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ conversationId, responsavelId }: AssignVariables) =>
            unwrapApi((await api.post<ApiResponse<AssignResultDto>>(`/${slug}/conversations/${conversationId}/assign`, { responsavelId })).data),
        onMutate: ({ conversationId, responsavelId, responsavelNome }) => applyOptimistic(queryClient, slug, new Set([conversationId]), { id: responsavelId, nome: responsavelNome }),
        onError: (error, _variables, snapshot) => {
            restore(queryClient, snapshot)
            // Destino que perdeu a elegibilidade: a lista do diálogo é refeita.
            if (apiErrorCode(error) === "SELLER_NOT_ELIGIBLE") void queryClient.invalidateQueries({ queryKey: assignableSellerKeys.all(slug) })
            toast.error(apiErrorMessage(error, "Não foi possível atribuir a conversa"))
        },
        onSuccess: (result, { responsavelNome }) => {
            const nome = result.responsavelNome ?? responsavelNome ?? "o vendedor"
            if (result.resultado === "inalterada") toast.info(`${nome} já é o responsável por esta conversa`)
            else toast.success(result.resultado === "transferida" ? `Conversa transferida para ${nome}` : `Conversa atribuída a ${nome}`)
        },
        onSettled: (_data, _error, { conversationId }) => {
            refresh(queryClient, slug, [conversationId])
            void queryClient.invalidateQueries({ queryKey: assignableSellerKeys.all(slug) })
        },
    })
}

export interface BulkAssignVariables {
    conversationIds: string[]
    responsavelId: string
    responsavelNome: string | null
    /** Nome de cada conversa (para o motivo das ignoradas no resumo). */
    names?: ReadonlyMap<string, string>
}

/**
 * Lote sem limite: a seleção vai em blocos de `ASSIGN_BATCH_MAX` (cada bloco é uma requisição
 * curta, dentro do tempo da Vercel) e os resultados viram UM resumo. Bloco que falhar inteiro conta
 * as conversas dele como ignoradas ("erro"); as ignoradas voltam ao estado real pela nova consulta.
 */
export function useBulkAssignConversations() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
    const mutation = useMutation({
        mutationFn: async ({ conversationIds, responsavelId }: BulkAssignVariables): Promise<BulkAssignResultDto> => {
            const blocks = chunk(conversationIds, ASSIGN_BATCH_MAX)
            const results: BulkAssignResultDto[] = []
            let done = 0
            setProgress({ done, total: conversationIds.length })
            for (const block of blocks) {
                try {
                    results.push(unwrapApi((await api.post<ApiResponse<BulkAssignResultDto>>(`/${slug}/conversations/assign`, { conversationIds: block, responsavelId })).data))
                } catch {
                    results.push({ aplicadas: [], ignoradas: block.map((id) => ({ id, motivo: "erro" as const })) })
                }
                done += block.length
                setProgress({ done, total: conversationIds.length })
            }
            return mergeBulkResults(results)
        },
        onMutate: ({ conversationIds, responsavelId, responsavelNome }) => applyOptimistic(queryClient, slug, new Set(conversationIds), { id: responsavelId, nome: responsavelNome }),
        onError: (error, _variables, snapshot) => {
            restore(queryClient, snapshot)
            toast.error(apiErrorMessage(error, "Não foi possível atribuir as conversas"))
        },
        onSuccess: (result, { names }) => {
            const summary = bulkAssignSummary(result, names)
            const description = summary.lines.length ? summary.lines.join("\n") : undefined
            if (result.aplicadas.length === 0) toast.error(summary.title, { description })
            else if (result.ignoradas.length) toast.warning(summary.title, { description })
            else toast.success(summary.title)
        },
        onSettled: (_data, _error, { conversationIds }) => {
            setProgress(null)
            refresh(queryClient, slug, conversationIds)
            void queryClient.invalidateQueries({ queryKey: assignableSellerKeys.all(slug) })
        },
    })
    return { ...mutation, progress }
}
