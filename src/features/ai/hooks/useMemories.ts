"use client"

import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { MemoryDto, MemoryMutationResult } from "../types"

/** Origem das memórias de uma lista: chave do cache e rota base (sem `/api`). */
export interface MemorySource {
    queryKey: QueryKey
    basePath: string
    /** Query string das chamadas (ex.: o escopo das memórias do Agente Assistente). */
    params?: Record<string, string>
    enabled?: boolean
}

export type MemoryAction = { type: "create"; texto: string } | { type: "update"; id: string; texto: string } | { type: "delete"; id: string }

/** Marca de memória ainda sem resposta do servidor (o resumo aparece quando a gravação volta). */
export const PENDING_PREFIX = "pendente-"

function optimistic(list: MemoryDto[], action: MemoryAction): MemoryDto[] {
    const now = new Date().toISOString()
    if (action.type === "create") return [{ id: `${PENDING_PREFIX}${Date.now()}`, texto: action.texto, resumo: "", autor: null, criadaEm: now, atualizadaEm: now }, ...list]
    if (action.type === "update") return list.map((item) => (item.id === action.id ? { ...item, id: item.id, texto: action.texto, resumo: "", atualizadaEm: now } : item))
    return list.filter((item) => item.id !== action.id)
}

/**
 * Lista de memórias (global, da empresa ou do contato) com criar/editar/excluir otimistas: a linha
 * entra (ou muda) na hora com o resumo "carregando" e, ao responder, mostra o título da memória no
 * Engramind (o do Redator, ou o provisório — a primeira frase — até ele ficar pronto).
 * Falha → volta ao estado anterior com toast.
 */
export function useMemories(source: MemorySource) {
    const queryClient = useQueryClient()
    // `params` só entra na chamada quando existe: as rotas sem escopo não mudam de assinatura (e os testes conferem).
    const params = source.params ? { params: source.params } : null
    const query = useQuery({
        queryKey: source.queryKey,
        queryFn: async () => unwrapApi((await (params ? api.get<ApiResponse<MemoryDto[]>>(source.basePath, params) : api.get<ApiResponse<MemoryDto[]>>(source.basePath))).data),
        enabled: source.enabled !== false,
    })
    const mutation = useMutation({
        mutationFn: async (action: MemoryAction): Promise<MemoryMutationResult | null> => {
            if (action.type === "create")
                return unwrapApi((await (params ? api.post<ApiResponse<MemoryMutationResult>>(source.basePath, { texto: action.texto }, params) : api.post<ApiResponse<MemoryMutationResult>>(source.basePath, { texto: action.texto }))).data)
            if (action.type === "update")
                return unwrapApi(
                    (
                        await (params
                            ? api.patch<ApiResponse<MemoryMutationResult>>(`${source.basePath}/${action.id}`, { texto: action.texto }, params)
                            : api.patch<ApiResponse<MemoryMutationResult>>(`${source.basePath}/${action.id}`, { texto: action.texto }))
                    ).data,
                )
            await (params ? api.delete(`${source.basePath}/${action.id}`, params) : api.delete(`${source.basePath}/${action.id}`))
            return null
        },
        onMutate: async (action) => {
            await queryClient.cancelQueries({ queryKey: source.queryKey })
            const previous = queryClient.getQueryData<MemoryDto[]>(source.queryKey)
            if (previous) queryClient.setQueryData<MemoryDto[]>(source.queryKey, optimistic(previous, action))
            return { previous }
        },
        onError: (error, _action, context) => {
            if (context?.previous) queryClient.setQueryData(source.queryKey, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar a memória"))
        },
        onSuccess: (result, action) => {
            if (result) {
                queryClient.setQueryData<MemoryDto[]>(source.queryKey, (current) => {
                    const list = current ?? []
                    if (action.type === "create") return [result.memoria, ...list.filter((item) => !item.id.startsWith(PENDING_PREFIX))]
                    return list.map((item) => (item.id === result.memoria.id ? result.memoria : item))
                })
                toast.success(action.type === "create" ? "Memória adicionada" : "Memória atualizada")
            } else toast.success("Memória excluída")
        },
        onSettled: () => void queryClient.invalidateQueries({ queryKey: source.queryKey }),
    })
    return { query, memories: query.data ?? [], mutate: mutation.mutate, pending: mutation.isPending }
}
