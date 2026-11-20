"use client"

import { useQuery } from "@tanstack/react-query"
import api from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { SourceStatusDto } from "@/features/data-sources/panels/types"

/**
 * Situação da fonte dos clientes da empresa da rota (painéis, avisos); refaz a cada 2 min e ao voltar
 * para a aba. Sob `["clients", slug]`: a sincronização (`clients-synced`) também a refaz.
 */
export function useSourceStatus() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: ["clients", slug, "source-status"],
        queryFn: async () => {
            const { data } = await api.get<ApiResponse<SourceStatusDto>>(`/${slug}/clients/source-status`)
            if (!data.success || !data.data) throw new Error(data.error ?? "Não foi possível consultar a situação da fonte dos clientes")
            return data.data
        },
        enabled: Boolean(slug),
        refetchInterval: 120_000,
        refetchOnWindowFocus: true,
    })
}
