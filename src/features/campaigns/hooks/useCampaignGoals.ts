"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { CampaignGoalProgressDto } from "../types"
import { campaignKeys } from "./useCampaigns"

/** Sob o detalhe da campanha: o tempo real (`campaign-updated`) refaz as metas junto. */
export const campaignGoalsKey = (slug: string, id: string) => [...campaignKeys.detail(slug, id), "goals"] as const

export function useCampaignGoals(id: string, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: campaignGoalsKey(slug, id),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CampaignGoalProgressDto[]>>(`/${slug}/campaigns/${id}/goals`)).data),
        enabled: Boolean(slug && id) && enabled,
    })
}

/** Realizado de uma meta personalizada, com resposta otimista e reversão se falhar. */
export function useSetGoalProgress(id: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = campaignGoalsKey(slug, id)
    return useMutation({
        mutationFn: async ({ goalTypeId, realizado }: { goalTypeId: string; realizado: number | null }) =>
            unwrapApi((await api.patch<ApiResponse<CampaignGoalProgressDto[]>>(`/${slug}/campaigns/${id}/goals/${goalTypeId}`, { realizado })).data),
        onMutate: async ({ goalTypeId, realizado }) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<CampaignGoalProgressDto[]>(key)
            queryClient.setQueryData<CampaignGoalProgressDto[]>(key, (rows) =>
                rows?.map((row) => {
                    if (row.goalTypeId !== goalTypeId) return row
                    const progresso = realizado === null || row.valor <= 0 ? null : realizado / row.valor
                    const atingida = progresso !== null && progresso >= 1
                    const status = realizado === null ? "aguardando" : atingida ? "atingida" : row.status === "atingida" || row.status === "aguardando" ? null : row.status
                    return { ...row, realizado, progresso, atingida, status, realizadoEm: new Date().toISOString() }
                }),
            )
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar o realizado."))
        },
        onSuccess: (rows) => {
            queryClient.setQueryData(key, rows)
            toast.success("Realizado atualizado.")
        },
    })
}
