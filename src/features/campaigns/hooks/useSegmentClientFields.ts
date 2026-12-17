"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { SegmentClientFieldDto } from "../types"

/**
 * Campos de lista do cliente do grupo "Dados do cliente" do segmento (ZC-87). A chave fica sob
 * `["clients", slug, "custom-fields"]`: o evento `custom-fields-updated` (`useCustomFieldsRealtime`) refaz a lista.
 */
export function useSegmentClientFields(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: ["clients", slug, "custom-fields", "campaign-segment"] as const,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<SegmentClientFieldDto[]>>(`/${slug}/campaigns/client-fields`)).data),
        enabled: enabled && Boolean(slug),
        staleTime: 60_000,
    })
}
