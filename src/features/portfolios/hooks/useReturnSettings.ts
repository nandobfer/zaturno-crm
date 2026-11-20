"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { ReturnSettingsInput, SaleTrialSettingsInput } from "../schemas"
import type { ReturnSettingsDto, SaleTrialSettingsDto } from "../types"
import { portfoliosKeys } from "./usePortfolios"

/** Configurações › Carteira › Devolução ao Bolsão (issue #88). */
export function useReturnSettings() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: portfoliosKeys.returnSettings(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ReturnSettingsDto>>(`/${slug}/settings/portfolio-return`)).data),
        enabled: Boolean(slug),
    })
}

export function useSaveReturnSettings() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: ReturnSettingsInput) => unwrapApi((await api.put<ApiResponse<ReturnSettingsDto>>(`/${slug}/settings/portfolio-return`, input)).data),
        onSuccess: (settings) => {
            queryClient.setQueryData(portfoliosKeys.returnSettings(slug), settings)
            toast.success(settings.ativa ? "Devolução ao Bolsão atualizada." : "Devolução ao Bolsão desligada.")
            void queryClient.invalidateQueries({ queryKey: ["clients", slug] })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a Devolução ao Bolsão")),
    })
}

/** Configurações › Carteira › Prazo para vender cliente do Bolsão (issue #245). */
export function useSaleTrialSettings() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: portfoliosKeys.saleTrialSettings(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<SaleTrialSettingsDto>>(`/${slug}/settings/portfolio-sale-trial`)).data),
        enabled: Boolean(slug),
    })
}

export function useSaveSaleTrialSettings() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: SaleTrialSettingsInput) => unwrapApi((await api.put<ApiResponse<SaleTrialSettingsDto>>(`/${slug}/settings/portfolio-sale-trial`, input)).data),
        onSuccess: (settings) => {
            queryClient.setQueryData(portfoliosKeys.saleTrialSettings(slug), settings)
            toast.success(settings.ativo ? "Prazo para vender cliente do Bolsão atualizado." : "Prazo para vender cliente do Bolsão desligado.")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar o prazo para vender cliente do Bolsão")),
    })
}
