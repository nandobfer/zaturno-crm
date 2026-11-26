"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import type { CampaignClientsDto } from "../types"
import { CLIENT_SITUATIONS, type ClientSituation } from "../utils/campaign-clients-filter"

/** Filtros da tela "Clientes" da campanha na URL (regional, filiais e vendedores = mesmos nomes do relatório). */
export interface CampaignClientsFilters {
    busca: string
    situacao: ClientSituation
    regional: string[]
    filiais: string[]
    vendedores: string[]
    /** Agente Classificador congelado na aprovação: classe (pelo nome) e motivo (`nao_indicado` incluso). */
    classe: string[]
    motivo: string[]
}

export const DEFAULT_CAMPAIGN_CLIENTS_FILTERS: CampaignClientsFilters = { busca: "", situacao: "todos", regional: [], filiais: [], vendedores: [], classe: [], motivo: [] }

export const CAMPAIGN_CLIENTS_FILTER_SCHEMA: UrlFilterSchema<CampaignClientsFilters> = {
    busca: urlFilterCodecs.string(),
    situacao: urlFilterCodecs.string(CLIENT_SITUATIONS),
    regional: urlFilterCodecs.strings(),
    filiais: urlFilterCodecs.strings(),
    vendedores: urlFilterCodecs.strings(),
    classe: urlFilterCodecs.strings(),
    motivo: urlFilterCodecs.strings(),
}

export function useCampaignClientsFilters() {
    return useUrlFilters(DEFAULT_CAMPAIGN_CLIENTS_FILTERS, CAMPAIGN_CLIENTS_FILTER_SCHEMA)
}

const list = (values: string[]) => (values.length ? values.join(",") : undefined)

/** Clientes da campanha no escopo; regional, filial e vendedor vão ao servidor (busca e situação ficam no cliente). */
export function useCampaignClients(id: string, filters: Pick<CampaignClientsFilters, "regional" | "filiais" | "vendedores">) {
    const slug = useCompanySlug()
    const scope = { regional: filters.regional, filiais: filters.filiais, vendedores: filters.vendedores }
    return useQuery({
        queryKey: ["campaigns", slug, "clients", id, scope] as const,
        queryFn: async () =>
            unwrapApi(
                (
                    await api.get<ApiResponse<CampaignClientsDto>>(`/${slug}/campaigns/${id}/clients`, {
                        params: { regional: list(scope.regional), filial: list(scope.filiais), vendedor: list(scope.vendedores) },
                    })
                ).data,
            ),
        placeholderData: keepPreviousData,
        enabled: Boolean(slug && id),
        retry: (count, error) => (error as { response?: { status?: number } })?.response?.status !== 404 && count < 2,
    })
}
