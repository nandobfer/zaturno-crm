"use client"

import { useEffect, useMemo, type Dispatch, type SetStateAction } from "react"
import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { PERIODS, type PeriodId } from "../utils/period"

/** Filtros do dashboard na URL (FR-062): a query string é a fonte única e sobrevive à troca de aba. */
export interface DashboardFilters {
    periodo: PeriodId
    de: string
    ate: string
    campanha: string[]
    filial: string[]
}

export const DEFAULT_DASHBOARD_FILTERS: DashboardFilters = { periodo: "30d", de: "", ate: "", campanha: [], filial: [] }

export const DASHBOARD_FILTER_SCHEMA: UrlFilterSchema<DashboardFilters> = {
    periodo: urlFilterCodecs.string(PERIODS),
    de: urlFilterCodecs.string(),
    ate: urlFilterCodecs.string(),
    campanha: urlFilterCodecs.strings(),
    filial: urlFilterCodecs.strings(),
}

/**
 * Parâmetros da API. Datas do período personalizado vão como meio-dia de Brasília para que o
 * servidor resolva o dia certo (início do dia inicial e fim do dia final).
 */
export function dashboardParams(filters: DashboardFilters): Record<string, string | undefined> {
    const custom = filters.periodo === "personalizado"
    return {
        periodo: filters.periodo,
        de: custom && filters.de ? `${filters.de}T12:00:00.000-03:00` : undefined,
        ate: custom && filters.ate ? `${filters.ate}T12:00:00.000-03:00` : undefined,
        campanha: filters.campanha.length ? filters.campanha.join(",") : undefined,
        filial: filters.filial.length ? filters.filial.join(",") : undefined,
    }
}

/**
 * Período personalizado com `de` depois de `ate` (ex.: link editado) vira o mesmo intervalo na
 * ordem certa: a tela já usa as datas ordenadas e a URL é corrigida uma vez.
 */
export function useDashboardFilters(): [DashboardFilters, Dispatch<SetStateAction<DashboardFilters>>, () => void] {
    const [filters, setFilters, reset] = useUrlFilters(DEFAULT_DASHBOARD_FILTERS, DASHBOARD_FILTER_SCHEMA)
    const inverted = filters.periodo === "personalizado" && Boolean(filters.de && filters.ate) && filters.de > filters.ate

    useEffect(() => {
        if (inverted) setFilters((current) => ({ ...current, de: current.ate, ate: current.de }))
    }, [inverted, setFilters])

    const ordered = useMemo(() => (inverted ? { ...filters, de: filters.ate, ate: filters.de } : filters), [filters, inverted])
    return [ordered, setFilters, reset]
}

export interface CampaignOption {
    id: string
    label: string
}

/** Campanhas da empresa para o filtro (só para quem pode ver campanhas). */
export function useDashboardCampaignOptions(enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: ["campaigns", slug, "dashboard-options"] as const,
        queryFn: async (): Promise<CampaignOption[]> =>
            unwrapApi((await api.get<ApiResponse<Array<{ id: string; codigo: string; nome: string }>>>(`/${slug}/campaigns`)).data).map((campaign) => ({
                id: campaign.id,
                label: `${campaign.codigo} · ${campaign.nome}`,
            })),
        enabled: Boolean(slug) && enabled,
        staleTime: 60_000,
    })
}
