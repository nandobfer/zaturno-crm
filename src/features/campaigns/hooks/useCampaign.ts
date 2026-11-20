"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { CampaignDetailDto } from "../types"
import { campaignKeys } from "./useCampaigns"

/** Detalhe da campanha (`input` alimenta o assistente; `podeEditar` decide leitura/edição). */
export function useCampaign(id: string | null | undefined) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: campaignKeys.detail(slug, id ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CampaignDetailDto>>(`/${slug}/campaigns/${id}`)).data),
        enabled: Boolean(slug && id),
    })
}
