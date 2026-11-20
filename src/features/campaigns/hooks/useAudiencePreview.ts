"use client"

import { useEffect, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { audiencePreviewSchema, type CampaignProductsInput, type SegmentInput } from "../schemas"
import type { AudiencePreviewDto } from "../types"
import { campaignKeys } from "./useCampaigns"

const DEBOUNCE_MS = 400

/**
 * Público estimado e régua de exclusão em tempo real (FR-052), com debounce enquanto o
 * segmento é editado. Cada cliente conta só no primeiro motivo de exclusão (regra do servidor).
 * O que a campanha divulga (`campanha`) vai sempre junto: base dos indicados do Garimpeiro e do
 * atalho "Produtos da campanha" do filtro de compra (issue #125).
 */
export function useAudiencePreview(segment: SegmentInput | undefined, enabled = true, products: CampaignProductsInput | null = null) {
    const slug = useCompanySlug()
    // Com a oferta/produtos, o servidor calcula também os indicados do Agente Garimpeiro (trocar recalcula).
    const serialized = JSON.stringify(segment ? { ...segment, campanha: products } : null)
    const [debounced, setDebounced] = useState(serialized)

    useEffect(() => {
        const timer = setTimeout(() => setDebounced(serialized), DEBOUNCE_MS)
        return () => clearTimeout(timer)
    }, [serialized])

    const parsed = audiencePreviewSchema.safeParse(JSON.parse(debounced))
    return useQuery({
        queryKey: campaignKeys.audience(slug, debounced),
        queryFn: async () => unwrapApi((await api.post<ApiResponse<AudiencePreviewDto>>(`/${slug}/campaigns/audience-preview`, parsed.data)).data),
        enabled: Boolean(slug) && enabled && parsed.success,
        placeholderData: keepPreviousData,
        staleTime: 30_000,
    })
}
