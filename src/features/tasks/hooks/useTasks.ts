"use client"

import { keepPreviousData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { portfolioKeys } from "@/features/portfolio/hooks/usePortfolio"
import type { AgendaView } from "@/features/agenda/constants"
import { TASKS_EVENT, TASKS_PAGE_SIZE } from "../constants"
import type { TaskQuerySituation, TaskSituation } from "../schemas"
import type { TaskListResponse } from "../types"

export interface TaskFilters {
    visao: AgendaView
    situacao: TaskSituation
    busca: string
    vendedor: string[]
    /** Só as tarefas de um cliente (ficha e link "Ver todas"). */
    cliente: string
}

/** Consulta da lista: os filtros da tela ou "ate_hoje" (bloco do Meu dia). */
export type TaskListQuery = Omit<TaskFilters, "situacao"> & { situacao: TaskQuerySituation }

export const taskKeys = {
    all: (slug: string) => ["tasks", slug] as const,
    list: (slug: string, filters: TaskListQuery) => ["tasks", slug, "list", filters] as const,
}

export function useTasks(filters: TaskListQuery, enabled = true) {
    const slug = useCompanySlug()
    return useInfiniteQuery({
        queryKey: taskKeys.list(slug, filters),
        initialPageParam: 0,
        queryFn: async ({ pageParam }) =>
            unwrapApi(
                (
                    await api.get<ApiResponse<TaskListResponse>>(`/${slug}/tasks`, {
                        params: {
                            visao: filters.visao,
                            situacao: filters.situacao,
                            busca: filters.busca || undefined,
                            vendedor: filters.visao === "equipe" && filters.vendedor.length ? filters.vendedor.join(",") : undefined,
                            clientId: filters.cliente || undefined,
                            offset: pageParam,
                            limit: TASKS_PAGE_SIZE,
                        },
                    })
                ).data,
            ),
        getNextPageParam: (last) => last.nextOffset ?? undefined,
        placeholderData: keepPreviousData,
        enabled: enabled && Boolean(slug),
    })
}

/** Tempo real: tarefa criada, alterada ou repassada por outra pessoa → as listas e a carteira refazem. */
export function useTasksRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        [TASKS_EVENT]: () => {
            void queryClient.invalidateQueries({ queryKey: taskKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: portfolioKeys.all(slug) })
        },
    })
}
