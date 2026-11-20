"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { campaignKeys } from "@/features/campaigns/hooks/useCampaigns"
import { audiencePreviewSchema, type CampaignInput } from "@/features/campaigns/schemas"
import { campaignProducts } from "@/features/campaigns/utils/campaign-products"
import type { StockDemandDto } from "@/features/campaigns/types"

/**
 * Demanda prevista por produto da campanha (Cobertura do estoque, issue #125): total comprado em 12
 * meses pelo segmento, calculado no servidor. Histórico gravado ou fonte trocada refaz pelo tempo real
 * do estoque (`useStockRealtime`, montado junto pela cobertura).
 */
export function useStockDemand(values: Pick<CampaignInput, "segmento" | "oferta" | "offerId">, enabled: boolean) {
    const slug = useCompanySlug()
    const parsed = audiencePreviewSchema.safeParse({ ...values.segmento, campanha: campaignProducts(values.oferta, values.offerId) })
    const serialized = JSON.stringify(parsed.success ? parsed.data : null)
    return useQuery({
        queryKey: campaignKeys.stockDemand(slug, serialized),
        queryFn: async () => unwrapApi((await api.post<ApiResponse<StockDemandDto>>(`/${slug}/campaigns/stock-demand`, parsed.data)).data),
        enabled: Boolean(slug) && enabled && parsed.success,
        placeholderData: keepPreviousData,
        staleTime: 30_000,
        retry: false,
    })
}
