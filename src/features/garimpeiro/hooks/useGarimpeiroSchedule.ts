"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { CronJobConfig } from "@/lib/integrations/catalog"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { integrationDetailKey } from "@/features/integrations/hooks/useIntegrations"
import type { CronJobStateDto } from "@/features/integrations/types"
import { garimpeiroKeys } from "./keys"

export interface GarimpeiroScheduleDto {
    job: CronJobConfig
    state: CronJobStateDto | null
    schedulerEnabled: boolean
}

/** A rotina do Agente Garimpeiro nos Crons (a MESMA da tela de Crons), lida e gravada pela aba global da IA. */
export function useGarimpeiroSchedule() {
    return useQuery({ queryKey: garimpeiroKeys.schedule, queryFn: async () => unwrapApi((await api.get<ApiResponse<GarimpeiroScheduleDto>>("/ai/garimpeiro/schedule")).data) })
}

export function useSaveGarimpeiroSchedule() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: Pick<CronJobConfig, "schedule" | "enabled">) => unwrapApi((await api.put<ApiResponse<GarimpeiroScheduleDto>>("/ai/garimpeiro/schedule", input)).data),
        onSuccess: (saved) => {
            queryClient.setQueryData(garimpeiroKeys.schedule, saved)
            void queryClient.invalidateQueries({ queryKey: integrationDetailKey("crons") })
            toast.success(saved.job.enabled ? "Rotina do Agente Garimpeiro salva" : "Rotina do Agente Garimpeiro desligada")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a rotina.")),
    })
}
