"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { CLIENTS_IMPORTANCE_EVENT } from "../constants"
import type { ImportanceSettingsInput } from "../schemas"
import type { ImportanceSettingsDto } from "../types"

export const importanceSettingsKey = (slug: string) => ["settings", slug, "portfolio-importance"] as const

/** Configurações › Carteira › Importância (issue #87). O recálculo refaz a distribuição em tempo real. */
export function useImportanceSettings() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({ [CLIENTS_IMPORTANCE_EVENT]: () => void queryClient.invalidateQueries({ queryKey: importanceSettingsKey(slug) }) })
    return useQuery({
        queryKey: importanceSettingsKey(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ImportanceSettingsDto>>(`/${slug}/settings/portfolio-importance`)).data),
        enabled: Boolean(slug),
    })
}

/** Salva com resposta otimista (reverte e avisa na falha); a importância é recalculada na hora pelo servidor. */
export function useSaveImportanceSettings() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: ImportanceSettingsInput) => unwrapApi((await api.put<ApiResponse<ImportanceSettingsDto>>(`/${slug}/settings/portfolio-importance`, input)).data),
        onMutate: async (input) => {
            await queryClient.cancelQueries({ queryKey: importanceSettingsKey(slug) })
            const previous = queryClient.getQueryData<ImportanceSettingsDto>(importanceSettingsKey(slug))
            if (previous) queryClient.setQueryData<ImportanceSettingsDto>(importanceSettingsKey(slug), { ...previous, ...input })
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(importanceSettingsKey(slug), context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar a Importância do cliente"))
        },
        onSuccess: (settings) => {
            queryClient.setQueryData(importanceSettingsKey(slug), settings)
            toast.success("Importância do cliente atualizada.")
            void queryClient.invalidateQueries({ queryKey: ["clients", slug] })
        },
    })
}
