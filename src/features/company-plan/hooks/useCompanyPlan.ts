"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { CompanyPlanUpdateInput } from "../schemas"
import type { CompanyPlanAdminDto, CompanyPlanCatalogDto, CompanyPlanOverviewDto } from "../types"
import { companyPlanKeys } from "./company-plan-keys"

/** Meu plano (ZC-12): plano, ciclo e consumo da empresa da rota. */
export function useCompanyPlanOverview(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: companyPlanKeys.overview(slug),
        enabled: enabled && Boolean(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CompanyPlanOverviewDto>>(`/${slug}/plan`)).data),
    })
}

/** Planos que a empresa vê no app (os ativos e o atual). */
export function useCompanyPlanCatalog(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: companyPlanKeys.catalog(slug),
        enabled: enabled && Boolean(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CompanyPlanCatalogDto>>(`/${slug}/plan/plans`)).data),
    })
}

/** Plano de uma empresa na administração da plataforma. */
export function useCompanyPlanAdmin(companyId: string, enabled = true) {
    return useQuery({
        queryKey: companyPlanKeys.admin(companyId),
        enabled,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CompanyPlanAdminDto>>(`/companies/${companyId}/plan`)).data),
    })
}

export function useSetCompanyPlan(companyId: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: CompanyPlanUpdateInput) => unwrapApi((await api.patch<ApiResponse<CompanyPlanAdminDto>>(`/companies/${companyId}/plan`, input)).data),
        onSuccess: (data) => {
            toast.success("Plano da empresa alterado")
            queryClient.setQueryData(companyPlanKeys.admin(companyId), data)
            void queryClient.invalidateQueries({ queryKey: companyPlanKeys.all })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível alterar o plano da empresa")),
    })
}

/** "Seguir assinatura" (ZC-23, D17): tira a sobreposição da administração. */
export function useFollowSubscription(companyId: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<CompanyPlanAdminDto>>(`/companies/${companyId}/plan/follow-subscription`)).data),
        onSuccess: (data) => {
            toast.success("A empresa voltou a seguir a assinatura")
            queryClient.setQueryData(companyPlanKeys.admin(companyId), data)
            void queryClient.invalidateQueries({ queryKey: companyPlanKeys.all })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível seguir a assinatura")),
    })
}
