"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { CampaignTemplateListDto } from "@/features/campaigns/types"
import { portfolioKeys } from "@/features/portfolio/hooks/usePortfolio"
import type { VisitSettingsData } from "../schemas"
import type { VisitSettingsDto } from "../types"
import { appointmentTypeKeys } from "@/features/agenda/hooks/useAppointmentTypes"
import { visitKeys } from "./useVisits"

/** Configurações › Carteira › Visitas (issue #51). */

export const visitSettingsKeys = {
    settings: (slug: string) => ["settings", slug, "visits"] as const,
    templates: (slug: string, numberId: string | null) => ["settings", slug, "visits", "templates", numberId ?? "unico"] as const,
}

export function useVisitSettings() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: visitSettingsKeys.settings(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<VisitSettingsDto>>(`/${slug}/settings/visits`)).data),
        enabled: Boolean(slug),
    })
}

/** Templates aprovados do número de envio do lembrete (ZC-37). */
export function useVisitReminderTemplates(enabled: boolean, numberId: string | null) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: visitSettingsKeys.templates(slug, numberId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CampaignTemplateListDto>>(`/${slug}/settings/visits/templates`, { params: { numero: numberId } })).data),
        enabled: enabled && Boolean(slug) && Boolean(numberId),
        retry: false,
        staleTime: 30_000,
    })
}

/** Salva com resposta otimista do interruptor (reverte e avisa na falha). */
export function useSaveVisitSettings() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = visitSettingsKeys.settings(slug)
    return useMutation({
        mutationFn: async (input: VisitSettingsData) => unwrapApi((await api.put<ApiResponse<VisitSettingsDto>>(`/${slug}/settings/visits`, input)).data),
        onMutate: async (input) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<VisitSettingsDto>(key)
            if (previous) queryClient.setQueryData<VisitSettingsDto>(key, { ...previous, ativo: input.ativo })
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar as Visitas"))
        },
        onSuccess: (settings) => {
            queryClient.setQueryData(key, settings)
            void queryClient.invalidateQueries({ queryKey: visitKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: portfolioKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: appointmentTypeKeys.all(slug) })
            toast.success(settings.ativo ? "Visitas atualizado." : "Visitas desligado.")
        },
    })
}
