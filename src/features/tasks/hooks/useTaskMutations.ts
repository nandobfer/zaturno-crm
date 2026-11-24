"use client"

import { useMutation, useQueryClient, type InfiniteData, type QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { portfolioKeys } from "@/features/portfolio/hooks/usePortfolio"
import { brasiliaDay } from "@/features/offers/constants"
import { taskStatus, type TaskStatus } from "../constants"
import type { TaskCancelData, TaskData, TaskPostponeData } from "../schemas"
import type { TaskDto, TaskListResponse } from "../types"
import { taskKeys } from "./useTasks"

type Lists = InfiniteData<TaskListResponse>
type Snapshot = Array<[QueryKey, Lists | undefined]>

/**
 * Aplica `change` à tarefa em todas as listas em cache (resposta otimista). Se o status muda, o contador dos grupos
 * (`grupos`, agregado do filtro) acompanha: −1 no grupo antigo e +1 no novo, até o servidor responder.
 */
export function patchTaskInLists(data: Lists | undefined, id: string, change: (task: TaskDto) => TaskDto): Lists | undefined {
    if (!data) return data
    const before = data.pages.flatMap((page) => page.items).find((task) => task.id === id)
    if (!before) return data
    const after = change(before)
    const from: TaskStatus = before.status
    const to: TaskStatus = after.status
    const regroup = (grupos: Record<TaskStatus, number>) => (from === to ? grupos : { ...grupos, [from]: Math.max(0, grupos[from] - 1), [to]: grupos[to] + 1 })
    return {
        ...data,
        pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((task) => (task.id === id ? after : task)),
            ...(page.grupos ? { grupos: regroup(page.grupos) } : {}),
        })),
    }
}

/** Concluir e reabrir na mesma fila: dois cliques rápidos na bolinha chegam ao servidor na ordem (ZC-40). */
const COMPLETION_SCOPE = { id: "task-completion" }

function useTaskCache() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = taskKeys.all(slug)
    return {
        slug,
        async optimistic(id: string, change: (task: TaskDto) => TaskDto): Promise<{ snapshot: Snapshot }> {
            await queryClient.cancelQueries({ queryKey: key })
            const snapshot: Snapshot = queryClient.getQueriesData<Lists>({ queryKey: key })
            for (const [queryKey, data] of snapshot) queryClient.setQueryData(queryKey, patchTaskInLists(data, id, change))
            return { snapshot }
        },
        rollback(snapshot: Snapshot | undefined) {
            for (const [queryKey, data] of snapshot ?? []) queryClient.setQueryData(queryKey, data)
        },
        refresh() {
            void queryClient.invalidateQueries({ queryKey: key })
            void queryClient.invalidateQueries({ queryKey: portfolioKeys.all(slug) })
        },
    }
}

/** Nova tarefa: some na lista assim que o servidor confirma (refaz as listas e a carteira). */
export function useCreateTask() {
    const cache = useTaskCache()
    return useMutation({
        mutationFn: async (data: TaskData) => unwrapApi((await api.post<ApiResponse<TaskDto>>(`/${cache.slug}/tasks`, data)).data),
        onSuccess: (task) => toast.success(task.historico.some((entry) => entry.tipo === "repassada") ? `Tarefa criada para ${task.responsavelNome ?? "o vendedor"}` : "Tarefa criada"),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível criar a tarefa.")),
        onSettled: () => cache.refresh(),
    })
}

/** Concluir: a tarefa muda de status na hora; em falha volta e o toast explica. */
export function useCompleteTask() {
    const cache = useTaskCache()
    return useMutation({
        scope: COMPLETION_SCOPE,
        mutationFn: async (task: TaskDto) => unwrapApi((await api.post<ApiResponse<TaskDto>>(`/${cache.slug}/tasks/${task.id}/complete`, {})).data),
        onMutate: (task) => cache.optimistic(task.id, (current) => ({ ...current, status: "concluida", concluidaEm: new Date().toISOString() })),
        onError: (error, _task, context) => {
            cache.rollback(context?.snapshot)
            toast.error(apiErrorMessage(error, "Não foi possível concluir a tarefa."))
        },
        onSuccess: () => toast.success("Tarefa concluída"),
        onSettled: () => cache.refresh(),
    })
}

/** Reabrir (desfazer a conclusão): volta pendente na hora, com o prazo que tinha (atrasada se venceu); em falha volta. */
export function useReopenTask() {
    const cache = useTaskCache()
    return useMutation({
        scope: COMPLETION_SCOPE,
        mutationFn: async (task: TaskDto) => unwrapApi((await api.post<ApiResponse<TaskDto>>(`/${cache.slug}/tasks/${task.id}/reopen`, {})).data),
        onMutate: (task) => cache.optimistic(task.id, (current) => ({ ...current, status: taskStatus("aberta", current.prazo, brasiliaDay(new Date())), concluidaEm: null })),
        onError: (error, _task, context) => {
            cache.rollback(context?.snapshot)
            toast.error(apiErrorMessage(error, "Não foi possível reabrir a tarefa."))
        },
        onSuccess: () => toast.success("Tarefa reaberta"),
        onSettled: () => cache.refresh(),
    })
}

export function usePostponeTask() {
    const cache = useTaskCache()
    return useMutation({
        mutationFn: async ({ task, data }: { task: TaskDto; data: TaskPostponeData }) => unwrapApi((await api.post<ApiResponse<TaskDto>>(`/${cache.slug}/tasks/${task.id}/postpone`, data)).data),
        onMutate: ({ task, data }) => cache.optimistic(task.id, (current) => ({ ...current, prazo: data.prazo, status: taskStatus("aberta", data.prazo, brasiliaDay(new Date())) })),
        onError: (error, _input, context) => {
            cache.rollback(context?.snapshot)
            toast.error(apiErrorMessage(error, "Não foi possível adiar a tarefa."))
        },
        onSuccess: () => toast.success("Tarefa adiada"),
        onSettled: () => cache.refresh(),
    })
}

export function useCancelTask() {
    const cache = useTaskCache()
    return useMutation({
        mutationFn: async ({ task, data }: { task: TaskDto; data: TaskCancelData }) => unwrapApi((await api.post<ApiResponse<TaskDto>>(`/${cache.slug}/tasks/${task.id}/cancel`, data)).data),
        onMutate: ({ task, data }) => cache.optimistic(task.id, (current) => ({ ...current, status: "cancelada", motivoCancelamento: data.motivo })),
        onError: (error, _input, context) => {
            cache.rollback(context?.snapshot)
            toast.error(apiErrorMessage(error, "Não foi possível cancelar a tarefa."))
        },
        onSuccess: () => toast.success("Tarefa cancelada"),
        onSettled: () => cache.refresh(),
    })
}

/** Repasse (gerente): o responsável muda na hora; em falha volta. */
export function useReassignTask() {
    const cache = useTaskCache()
    return useMutation({
        mutationFn: async ({ task, responsavelId }: { task: TaskDto; responsavelId: string; responsavelNome: string | null }) =>
            unwrapApi((await api.post<ApiResponse<TaskDto>>(`/${cache.slug}/tasks/${task.id}/reassign`, { responsavelId })).data),
        onMutate: ({ task, responsavelId, responsavelNome }) => cache.optimistic(task.id, (current) => ({ ...current, responsavelId, responsavelNome })),
        onError: (error, _input, context) => {
            cache.rollback(context?.snapshot)
            toast.error(apiErrorMessage(error, "Não foi possível repassar a tarefa."))
        },
        onSuccess: (task) => toast.success(`Tarefa repassada para ${task.responsavelNome ?? "o vendedor"}`),
        onSettled: () => cache.refresh(),
    })
}
