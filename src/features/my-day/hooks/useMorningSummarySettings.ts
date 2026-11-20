"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { CampaignTemplateListDto } from "@/features/campaigns/types"
import type { MorningSummarySettingsData } from "../schemas"
import type { MorningSummarySettingsDto } from "../types"

/** Configurações › Carteira › Resumo matinal (issue #90). */

export const morningSummaryKeys = {
    settings: (slug: string) => ["settings", slug, "morning-summary"] as const,
    templates: (slug: string) => ["settings", slug, "morning-summary", "templates"] as const,
}

export function useMorningSummarySettings() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: morningSummaryKeys.settings(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MorningSummarySettingsDto>>(`/${slug}/settings/morning-summary`)).data),
        enabled: Boolean(slug),
    })
}

/** Templates aprovados do número em uso (só para quem altera o resumo). */
export function useMorningSummaryTemplates(enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: morningSummaryKeys.templates(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CampaignTemplateListDto>>(`/${slug}/settings/morning-summary/templates`)).data),
        enabled: enabled && Boolean(slug),
        retry: false,
        staleTime: 30_000,
    })
}

/** Salva com resposta otimista (o template continua o gravado até o servidor confirmar). */
export function useSaveMorningSummarySettings() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = morningSummaryKeys.settings(slug)
    return useMutation({
        mutationFn: async (input: MorningSummarySettingsData) => unwrapApi((await api.put<ApiResponse<MorningSummarySettingsDto>>(`/${slug}/settings/morning-summary`, input)).data),
        onMutate: async (input) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<MorningSummarySettingsDto>(key)
            if (previous) queryClient.setQueryData<MorningSummarySettingsDto>(key, { ...previous, ativo: input.ativo, horario: input.horario, dias: input.dias })
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar o Resumo matinal"))
        },
        onSuccess: (settings) => {
            queryClient.setQueryData(key, settings)
            void queryClient.invalidateQueries({ queryKey: ["my-day", slug] })
            toast.success(settings.ativo ? "Resumo matinal atualizado." : "Resumo matinal desligado.")
        },
    })
}
