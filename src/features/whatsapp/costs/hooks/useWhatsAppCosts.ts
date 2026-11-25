"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { UsageRangeQuery } from "@/features/integrations/usage-range"
import type { CostBannerDto } from "@/features/company-plan/utils/cost-banner"
import { WHATSAPP_COSTS_CHANGED_EVENT } from "../constants"
import type { SpendLimitInput } from "../schemas"
import type { SpendLimitSaveResult } from "../limits-service"
import type { RealCostDto, WhatsAppCostsDto } from "../types"

export const whatsAppCostKeys = {
    all: (slug: string) => ["whatsapp-costs", slug] as const,
    estimate: (slug: string, query: UsageRangeQuery | null, numero: string) => ["whatsapp-costs", slug, "estimado", query, numero] as const,
    real: (slug: string, query: UsageRangeQuery | null, numero: string) => ["whatsapp-costs", slug, "real", query, numero] as const,
    banner: (slug: string) => ["whatsapp-costs", slug, "faixa"] as const,
}

const params = (query: UsageRangeQuery | null, numero: string) => ({ ...(query ?? {}), ...(numero ? { numero } : {}) })

/** Custo estimado e limites (ZC-45). `query: null` = período inválido (não consulta). */
export function useWhatsAppCosts(query: UsageRangeQuery | null, numero: string) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: whatsAppCostKeys.estimate(slug, query, numero),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<WhatsAppCostsDto>>(`/${slug}/settings/whatsapp/costs`, { params: params(query, numero) })).data),
        enabled: Boolean(slug) && query !== null,
        placeholderData: (previous) => previous,
        retry: false,
    })
}

/** "Custo real na Meta" (rota própria: a falha da Meta não derruba o estimado). */
export function useWhatsAppRealCost(query: UsageRangeQuery | null, numero: string) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: whatsAppCostKeys.real(slug, query, numero),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<RealCostDto>>(`/${slug}/settings/whatsapp/costs/real`, { params: params(query, numero) })).data),
        enabled: Boolean(slug) && query !== null,
        retry: false,
    })
}

/** "Definir limite mensal": refaz custos e faixa (o alerta chega pelo `alerts-changed`). */
export function useSaveSpendLimit() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: SpendLimitInput) => unwrapApi((await api.put<ApiResponse<SpendLimitSaveResult>>(`/${slug}/settings/whatsapp/costs/limits`, input)).data),
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: whatsAppCostKeys.all(slug) }),
    })
}

/** Tempo real: limites alterados por outra pessoa refazem a aba e a faixa. */
export function useWhatsAppCostsRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({ [WHATSAPP_COSTS_CHANGED_EVENT]: () => void queryClient.invalidateQueries({ queryKey: whatsAppCostKeys.all(slug) }) })
}

/** Faixa de custo no topo (ZC-45). */
export function useCostBanner(enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: whatsAppCostKeys.banner(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CostBannerDto>>(`/${slug}/whatsapp/cost-banner`)).data),
        enabled: Boolean(slug) && enabled,
        staleTime: 60_000,
        retry: false,
    })
}
