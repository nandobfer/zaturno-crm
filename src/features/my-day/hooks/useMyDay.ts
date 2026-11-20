"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { portfolioKeys, usePortfolioRealtime } from "@/features/portfolio/hooks/usePortfolio"
import { useAgendaRealtime } from "@/features/agenda/hooks/useAppointments"
import { useTasksRealtime } from "@/features/tasks/hooks/useTasks"
import type { MyDayPreferencesData } from "../schemas"
import type { MyDayPreferencesDto, WhoToServeResponse } from "../types"

/**
 * Meu dia (issue #90). "Quem atender hoje" fica sob a chave da Minha carteira: os eventos de clientes, leads,
 * tarefas e compromissos que já refazem a carteira refazem o bloco também.
 */

export const myDayKeys = {
    whoToServe: (slug: string) => [...portfolioKeys.all(slug), "who-to-serve"] as const,
    preferences: (slug: string) => ["my-day", slug, "preferences"] as const,
}

export function useWhoToServe(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: myDayKeys.whoToServe(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<WhoToServeResponse>>(`/${slug}/my-day/who-to-serve`)).data),
        enabled: enabled && Boolean(slug),
    })
}

/** Tempo real do Meu dia: tarefas, compromissos e a carteira (inclui "Quem atender hoje"). */
export function useMyDayRealtime() {
    useTasksRealtime()
    useAgendaRealtime()
    usePortfolioRealtime()
}

export function useMyDayPreferences() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: myDayKeys.preferences(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MyDayPreferencesDto>>(`/${slug}/my-day/preferences`)).data),
        enabled: Boolean(slug),
    })
}

/** Salva com resposta otimista (reverte e avisa na falha). */
export function useSaveMyDayPreferences() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = myDayKeys.preferences(slug)
    return useMutation({
        mutationFn: async (input: MyDayPreferencesData) => unwrapApi((await api.put<ApiResponse<MyDayPreferencesDto>>(`/${slug}/my-day/preferences`, input)).data),
        onMutate: async (input) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<MyDayPreferencesDto>(key)
            if (previous) queryClient.setQueryData<MyDayPreferencesDto>(key, { ...previous, ...input })
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar as preferências do resumo matinal"))
        },
        onSuccess: (preferences) => {
            queryClient.setQueryData(key, preferences)
            toast.success(preferences.receberResumo ? "Preferências do resumo matinal salvas." : "Resumo matinal desligado para você.")
        },
    })
}
