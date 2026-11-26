"use client"

import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { INDICATION_REASONS } from "../constants"
import type { IndicationResultsDto, OpportunitiesResponse } from "../types"

/**
 * Oportunidades e Resultado das indicações. As chaves ficam sob `["classificador", slug]`: o tempo real
 * da classificação (`useClassificadorRealtime`) as refaz.
 */

export interface OpportunityFilters {
    classe: string[]
    recompra: string[]
    filial: string[]
    vendedor: string[]
}

export const DEFAULT_OPPORTUNITY_FILTERS: OpportunityFilters = { classe: [], recompra: [], filial: [], vendedor: [] }

const OPPORTUNITY_SCHEMA: UrlFilterSchema<OpportunityFilters> = {
    classe: urlFilterCodecs.strings(),
    recompra: urlFilterCodecs.strings<string>(["momento", "atrasado"]),
    filial: urlFilterCodecs.strings(),
    vendedor: urlFilterCodecs.strings(),
}

export const useOpportunityFilters = () => useUrlFilters(DEFAULT_OPPORTUNITY_FILTERS, OPPORTUNITY_SCHEMA)

const PAGE_SIZE = 50
const list = (values: readonly string[]) => (values.length ? values.join(",") : undefined)

export function useOpportunities(filters: OpportunityFilters, enabled = true) {
    const slug = useCompanySlug()
    return useInfiniteQuery({
        queryKey: ["classificador", slug, "opportunities", filters] as const,
        initialPageParam: 0,
        queryFn: async ({ pageParam }) =>
            unwrapApi(
                (
                    await api.get<ApiResponse<OpportunitiesResponse>>(`/${slug}/classificador/opportunities`, {
                        params: { classe: list(filters.classe), recompra: list(filters.recompra), filial: list(filters.filial), vendedor: list(filters.vendedor), offset: pageParam, limit: PAGE_SIZE },
                    })
                ).data,
            ),
        getNextPageParam: (last) => last.nextOffset ?? undefined,
        placeholderData: keepPreviousData,
        enabled: enabled && Boolean(slug),
    })
}

export interface ResultsFilters {
    de: string
    ate: string
    campanha: string[]
    motivo: string[]
    classe: string[]
}

export const DEFAULT_RESULTS_FILTERS: ResultsFilters = { de: "", ate: "", campanha: [], motivo: [], classe: [] }

const RESULTS_SCHEMA: UrlFilterSchema<ResultsFilters> = {
    de: urlFilterCodecs.string(),
    ate: urlFilterCodecs.string(),
    campanha: urlFilterCodecs.strings(),
    motivo: urlFilterCodecs.strings<string>([...INDICATION_REASONS]),
    classe: urlFilterCodecs.strings(),
}

export const useResultsFilters = () => useUrlFilters(DEFAULT_RESULTS_FILTERS, RESULTS_SCHEMA)

export function useIndicationResults(filters: ResultsFilters, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: ["classificador", slug, "results", filters] as const,
        queryFn: async () =>
            unwrapApi(
                (
                    await api.get<ApiResponse<IndicationResultsDto>>(`/${slug}/classificador/results`, {
                        params: { de: filters.de || undefined, ate: filters.ate || undefined, campanha: list(filters.campanha), motivo: list(filters.motivo), classe: list(filters.classe) },
                    })
                ).data,
            ),
        placeholderData: keepPreviousData,
        enabled: enabled && Boolean(slug),
    })
}
