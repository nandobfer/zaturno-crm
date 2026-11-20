"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { ClientDetailDto, MemoryDto } from "../types"
import { clientKeys, unwrapApi } from "./useClients"

/**
 * Memórias do cliente com RESPOSTA OTIMISTA: adicionar/arquivar/restaurar reflete na hora e,
 * em falha, a lista volta ao estado anterior (animado pela lista) com toast.
 */

type MemoryAction = { type: "add"; texto: string } | { type: "archive"; memoryId: string } | { type: "restore"; memoryId: string }

function applyOptimistic(memories: MemoryDto[], action: MemoryAction): MemoryDto[] {
    if (action.type === "add") {
        const temp: MemoryDto = { id: `temp-${Date.now()}`, texto: action.texto.trim(), ativa: true, arquivadaEm: null, criadaEm: new Date().toISOString(), autor: "" }
        return [temp, ...memories]
    }
    const ativa = action.type === "restore"
    return memories.map((memory) =>
        memory.id === action.memoryId ? { ...memory, ativa, arquivadaEm: ativa ? null : new Date().toISOString() } : memory,
    )
}

export function useMemoryMutation(clientId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = clientKeys.detail(slug, clientId)

    return useMutation({
        mutationFn: async (action: MemoryAction) => {
            const base = `/${slug}/clients/${clientId}/memories`
            if (action.type === "add") return unwrapApi((await api.post<ApiResponse<MemoryDto[]>>(base, { texto: action.texto })).data)
            if (action.type === "archive") return unwrapApi((await api.delete<ApiResponse<MemoryDto[]>>(`${base}/${action.memoryId}`)).data)
            return unwrapApi((await api.post<ApiResponse<MemoryDto[]>>(`${base}/${action.memoryId}/restore`)).data)
        },
        onMutate: async (action) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<ClientDetailDto>(key)
            if (previous) queryClient.setQueryData<ClientDetailDto>(key, { ...previous, memorias: applyOptimistic(previous.memorias, action) })
            return { previous }
        },
        onError: (error, _action, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar a memória"))
        },
        onSuccess: (memorias) => {
            queryClient.setQueryData<ClientDetailDto>(key, (current) => (current ? { ...current, memorias } : current))
        },
    })
}
