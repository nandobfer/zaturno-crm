"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import api, { apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { BatchCreateInput, BatchRetryInput } from "../schemas"
import type { BatchResultDto, BatchRetryDto, BatchReviewDto } from "../services/batch-create-service"
import { adminUserKeys } from "./useUsersAdmin"

function unwrap<T>(data: ApiResponse<T>): T {
    if (data.data === undefined) throw new Error(data.error ?? "Resposta inválida")
    return data.data
}

/** Revisão do cadastro em lote: classifica cada linha no servidor, sem gravar. */
export function useReviewBatch() {
    return useMutation({
        mutationFn: async (input: BatchCreateInput) => unwrap((await api.post<ApiResponse<BatchReviewDto>>("/users/batch-create/validate", input)).data),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível revisar a lista")),
    })
}

/** Envio do cadastro em lote. A lista de usuários é recarregada ao final (ganha os cadastrados). */
export function useCreateBatch() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: BatchCreateInput) => unwrap((await api.post<ApiResponse<BatchResultDto>>("/users/batch-create", input)).data),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível cadastrar a lista")),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: adminUserKeys.all }),
    })
}

/** "Tentar de novo" só com as pessoas que falharam. */
export function useRetryBatch() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: BatchRetryInput) => unwrap((await api.post<ApiResponse<BatchRetryDto>>("/users/batch-create/retry", input)).data),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível cadastrar de novo")),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: adminUserKeys.all }),
    })
}
