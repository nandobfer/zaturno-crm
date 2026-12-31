"use client"

import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { ConversionDetailDto, ConversionListDto, ConversionSimulationDto } from "../conversions/types"
import { marketingKeys } from "./useMarketing"

/** Conversões de um lead (ZC-95), sob `marketingKeys.all`: o tempo real do módulo já as refaz. */
export const conversionKeys = {
    list: (slug: string, leadId: string, page: number) => [...marketingKeys.all(slug), "conversions", leadId, page] as const,
    detail: (slug: string, leadId: string, id: string) => [...marketingKeys.all(slug), "conversions", leadId, "detail", id] as const,
}

const path = (slug: string, leadId: string) => `/${slug}/leads/${leadId}/marketing/conversions`

export function useLeadConversions(leadId: string, page: number) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: conversionKeys.list(slug, leadId, page),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ConversionListDto>>(path(slug, leadId), { params: { page } })).data),
        placeholderData: keepPreviousData,
        enabled: Boolean(slug && leadId),
    })
}

export function useLeadConversion(leadId: string, id: string) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: conversionKeys.detail(slug, leadId, id),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ConversionDetailDto>>(`${path(slug, leadId)}/${id}`)).data),
        enabled: Boolean(slug && leadId && id),
    })
}

/** Prévia sem gravação: não altera nenhuma consulta. */
export function useSimulateConversion() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async ({ leadId, eventoId }: { leadId: string; eventoId: string }) => unwrapApi((await api.post<ApiResponse<ConversionSimulationDto>>(`${path(slug, leadId)}/simulate`, { eventoId })).data),
    })
}
