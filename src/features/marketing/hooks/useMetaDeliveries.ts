"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { EvidenceSaveInput } from "../conversions/destinations/meta-whatsapp/schemas"
import type { ConversionEvidenceDto } from "../conversions/destinations/meta-whatsapp/types"
import type { ConversionDetailDto } from "../conversions/types"
import { marketingKeys } from "./useMarketing"

/** Comprovação do canal e ações sobre os envios de uma conversão (ZC-100). */

const path = (slug: string, leadId: string, conversionId: string) => `/${slug}/leads/${leadId}/marketing/conversions/${conversionId}`

export function useConversionEvidence(leadId: string, conversionId: string, conversationId: string) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: [...marketingKeys.all(slug), "conversions", leadId, "evidence", conversionId, conversationId],
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ConversionEvidenceDto>>(`${path(slug, leadId, conversionId)}/evidence`, { params: conversationId ? { conversationId } : {} })).data),
        enabled: Boolean(slug && leadId && conversionId),
    })
}

function useConversionMutation<Input, Output>(leadId: string, run: (slug: string, input: Input) => Promise<{ data: ApiResponse<Output> }>) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: Input) => unwrapApi((await run(slug, input)).data),
        onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: [...marketingKeys.all(slug), "conversions", leadId] }),queryClient.invalidateQueries({queryKey:[...marketingKeys.all(slug),"dashboard"]})]),
    })
}

export const useSaveEvidence = (leadId: string, conversionId: string) => useConversionMutation<EvidenceSaveInput, ConversionEvidenceDto>(leadId, (slug, input) => api.put(`${path(slug, leadId, conversionId)}/evidence`, input))

export const useReprocessMeta = (leadId: string, conversionId: string) => useConversionMutation<{id:string;tentativas:number;situacao:string}, ConversionDetailDto>(leadId, (slug, {id,...seen}) => api.post(`${path(slug, leadId, conversionId)}/meta/${id}/reprocess`, seen))

export const useResolveMeta = (leadId: string, conversionId: string) =>
    useConversionMutation<{ deliveryId: string; tentativa: string; recebido: boolean }, ConversionDetailDto>(leadId, (slug, { deliveryId, ...input }) => api.post(`${path(slug, leadId, conversionId)}/meta/${deliveryId}/resolve`, input))
