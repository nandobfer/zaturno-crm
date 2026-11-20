"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { DashboardSettingsInput } from "@/features/dashboard-settings/schemas"
import type { DashboardSettingsDto } from "@/features/dashboard-settings/types"

export const dashboardSettingsKeys = { all: (slug: string) => ["settings", slug, "dashboards"] as const }

export function useDashboardSettings(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: dashboardSettingsKeys.all(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<DashboardSettingsDto>>(`/${slug}/settings/dashboards`)).data),
        enabled: Boolean(slug) && enabled,
        retry: false,
    })
}

/** Tempo real: outra pessoa alterou a configuração → refaz a aba e os relatórios abertos. */
export function useDashboardSettingsRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        "dashboard-settings-updated": () => {
            void queryClient.invalidateQueries({ queryKey: dashboardSettingsKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: ["dashboard", slug] })
        },
    })
}

/**
 * Grava a configuração inteira com resposta otimista (a lista muda na hora) e reversão se falhar.
 * `successMessage` personaliza o toast de cada ação (incluir, editar, excluir, prazo).
 */
export function useSaveDashboardSettings() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = dashboardSettingsKeys.all(slug)
    return useMutation({
        mutationFn: async ({ input }: { input: DashboardSettingsInput; successMessage: string }) =>
            unwrapApi((await api.put<ApiResponse<DashboardSettingsDto>>(`/${slug}/settings/dashboards`, input)).data),
        onMutate: async ({ input }) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<DashboardSettingsDto>(key)
            if (previous) {
                queryClient.setQueryData<DashboardSettingsDto>(key, {
                    ...previous,
                    prazoNaoEntregueHoras: input.prazoNaoEntregueHoras,
                    indicadoresVolume: input.indicadoresVolume.map((item, index) => ({ ...item, id: item.id ?? `novo-${index}` })),
                })
            }
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar a configuração."))
        },
        onSuccess: (settings, { successMessage }) => {
            queryClient.setQueryData(key, settings)
            void queryClient.invalidateQueries({ queryKey: ["dashboard", slug] })
            toast.success(successMessage)
        },
    })
}
