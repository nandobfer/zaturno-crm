"use client"

import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { type FunnelAutomations, type FunnelBoardDto, type FunnelColumnDto } from "../board"
import type { AutomationsInput, ColumnInput } from "../board-schemas"
import { funnelBoardKeys, funnelBoardPath } from "./useFunnelBoard"
import { funnelKeys } from "./useFunnel"

/**
 * Mutações do quadro do funil (ZC-29), no padrão do `useColumnMutations` do Opex: editar, excluir,
 * reordenar e trocar as automações mudam o cache na hora e voltam, com toast, se o servidor recusar;
 * criar recarrega (a chave nova vem do servidor). O estado final é sempre o do servidor.
 */

type Snapshot = FunnelBoardDto | undefined

function useBoardCache() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = funnelBoardKeys.all(slug)
    const path = funnelBoardPath(slug)
    return {
        slug,
        key,
        path,
        queryClient,
        /** Aplica a mudança otimista e devolve o quadro anterior (para reverter). */
        async apply(update: (board: FunnelBoardDto) => FunnelBoardDto): Promise<Snapshot> {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<FunnelBoardDto>(key)
            if (previous) queryClient.setQueryData(key, update(previous))
            return previous
        },
        restore(previous: Snapshot) {
            if (previous) queryClient.setQueryData(key, previous)
        },
        /** Recarrega o quadro e o kanban da empresa. */
        settle(refresh: QueryKey = funnelKeys.all(slug)) {
            void queryClient.invalidateQueries({ queryKey: key })
            void queryClient.invalidateQueries({ queryKey: refresh })
        },
    }
}

/** Editar nome, cor, ícone, descrição e regras (PATCH), com resposta otimista. */
export function useUpdateFunnelColumn() {
    const cache = useBoardCache()
    return useMutation({
        mutationFn: async ({ key, data }: { key: string; data: Partial<ColumnInput> }) => unwrapApi((await api.patch<ApiResponse<FunnelBoardDto>>(`${cache.path}/columns/${key}`, data)).data),
        onMutate: ({ key, data }) => cache.apply((board) => ({ ...board, colunas: board.colunas.map((column) => (column.key === key ? { ...column, ...data } : column)) })),
        onError: (error, _input, previous) => {
            cache.restore(previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar a coluna."))
        },
        onSuccess: () => toast.success("Coluna salva."),
        onSettled: () => cache.settle(),
    })
}

/** Criar coluna de andamento logo depois de `afterKey` (ou no fim do kanban). */
export function useCreateFunnelColumn() {
    const cache = useBoardCache()
    return useMutation({
        mutationFn: async ({ afterKey, data }: { afterKey?: string | null; data: ColumnInput }) =>
            unwrapApi((await api.post<ApiResponse<FunnelBoardDto>>(`${cache.path}/columns`, { ...data, afterKey: afterKey ?? null })).data),
        onSuccess: (board) => {
            cache.queryClient.setQueryData(cache.key, board)
            toast.success("Coluna criada.")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível criar a coluna.")),
        onSettled: () => cache.settle(),
    })
}

/** Excluir coluna (409 `COLUMN_AUTOMATION_IN_USE`/`COLUMN_NOT_EMPTY` explicam o motivo no toast). */
export function useDeleteFunnelColumn() {
    const cache = useBoardCache()
    return useMutation({
        mutationFn: async (key: string) => unwrapApi((await api.delete<ApiResponse<FunnelBoardDto>>(`${cache.path}/columns/${key}`)).data),
        onMutate: (key) =>
            cache.apply((board) => ({
                ...board,
                colunas: board.colunas.filter((column) => column.key !== key),
                ordem: board.ordem.filter((item) => item !== key),
            })),
        onError: (error, _key, previous) => {
            cache.restore(previous)
            toast.error(apiErrorMessage(error, "Não foi possível excluir a coluna."))
        },
        onSuccess: (board) => {
            cache.queryClient.setQueryData(cache.key, board)
            toast.success("Coluna excluída.")
        },
        onSettled: () => cache.settle(),
    })
}

/** Reordenar com resposta otimista; `mergeVisibleOrder` recoloca a nova ordem das visíveis no quadro inteiro. */
export function useReorderFunnelColumns() {
    const cache = useBoardCache()
    return useMutation({
        mutationFn: async (ordem: string[]) => unwrapApi((await api.put<ApiResponse<FunnelBoardDto>>(`${cache.path}/columns/order`, { ordem })).data),
        onMutate: (ordem) => cache.apply((board) => ({ ...board, ordem })),
        onError: (error, _ordem, previous) => {
            cache.restore(previous)
            toast.error(apiErrorMessage(error, "Não foi possível reordenar as colunas. Recarregue e tente de novo."))
        },
        onSettled: () => cache.settle(),
    })
}

/** Automações do funil (entrada, resposta do cliente e primeira cotação), com resposta otimista. */
export function useUpdateFunnelAutomations() {
    const cache = useBoardCache()
    return useMutation({
        mutationFn: async (automacoes: AutomationsInput) => unwrapApi((await api.put<ApiResponse<FunnelBoardDto>>(`${cache.path}/automations`, automacoes)).data),
        onMutate: (automacoes) => cache.apply((board) => ({ ...board, automacoes: automacoes as FunnelAutomations })),
        onError: (error, _automacoes, previous) => {
            cache.restore(previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar as automações."))
        },
        onSuccess: (board) => cache.queryClient.setQueryData(cache.key, board),
        onSettled: () => cache.settle(),
    })
}

/** Restaurar padrão (colunas de fábrica, ordem e automações); não apaga colunas criadas pela pessoa. */
export function useRestoreFunnelBoard() {
    const cache = useBoardCache()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<FunnelBoardDto>>(`${cache.path}/restore`, {})).data),
        onSuccess: (board) => {
            cache.queryClient.setQueryData(cache.key, board)
            toast.success("Funil restaurado ao padrão.")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível restaurar o padrão.")),
        onSettled: () => cache.settle(),
    })
}

/** Já existe este nome no quadro? (aviso do formulário, sem bloquear: quem decide é a pessoa.) */
export const duplicateName = (colunas: readonly FunnelColumnDto[], nome: string, exceptKey?: string): boolean =>
    colunas.some((column) => column.key !== exceptKey && column.nome.trim().toLocaleLowerCase("pt-BR") === nome.trim().toLocaleLowerCase("pt-BR"))
