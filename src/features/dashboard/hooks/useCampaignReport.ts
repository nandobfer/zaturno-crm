"use client"

import { useEffect, useRef } from "react"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import type { CampaignReportDto } from "../types"

/**
 * Filtros da aba "Por campanha", na URL. Regional, filiais e vendedores usam os mesmos nomes da
 * tela de clientes da campanha, para "Ver clientes da campanha" levar os filtros junto.
 */
export interface CampaignReportFilters {
    campanhaId: string
    diaDe: string
    diaAte: string
    regional: string[]
    filiais: string[]
    vendedores: string[]
}

export const DEFAULT_CAMPAIGN_REPORT_FILTERS: CampaignReportFilters = { campanhaId: "", diaDe: "", diaAte: "", regional: [], filiais: [], vendedores: [] }

const SCHEMA: UrlFilterSchema<CampaignReportFilters> = {
    campanhaId: urlFilterCodecs.string(),
    diaDe: urlFilterCodecs.string(),
    diaAte: urlFilterCodecs.string(),
    regional: urlFilterCodecs.strings(),
    filiais: urlFilterCodecs.strings(),
    vendedores: urlFilterCodecs.strings(),
}

export function useCampaignReportFilters() {
    return useUrlFilters(DEFAULT_CAMPAIGN_REPORT_FILTERS, SCHEMA)
}

const list = (values: string[]) => (values.length ? values.join(",") : undefined)

export function campaignReportParams(filters: CampaignReportFilters): Record<string, string | undefined> {
    return {
        campanhaId: filters.campanhaId || undefined,
        de: filters.diaDe || undefined,
        ate: filters.diaAte || undefined,
        regional: list(filters.regional),
        filial: list(filters.filiais),
        vendedor: list(filters.vendedores),
    }
}

export const campaignReportKeys = {
    all: (slug: string) => ["dashboard", slug, "campaign-report"] as const,
    data: (slug: string, filters: CampaignReportFilters) => ["dashboard", slug, "campaign-report", filters] as const,
}

export function useCampaignReport(filters: CampaignReportFilters) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: campaignReportKeys.data(slug, filters),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CampaignReportDto>>(`/${slug}/dashboard/campaign-report`, { params: campaignReportParams(filters) })).data),
        placeholderData: keepPreviousData,
        enabled: Boolean(slug),
        // Em disparo, os números mudam a todo momento: refaz também por tempo (quem tem filial
        // restrita não recebe os eventos de campanha, que são da empresa inteira).
        refetchInterval: (query) => (query.state.data?.campanha?.status === "em_disparo" ? 60_000 : false),
    })
}

const REALTIME_THROTTLE_MS = 5_000

/**
 * Tempo real: envios, respostas e movimentos do funil refazem o relatório e a tela de clientes da
 * campanha. Durante o disparo chegam muitos eventos: no máximo uma atualização a cada 5 s.
 */
export function useCampaignReportRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
    useEffect(
        () => () => {
            if (timer.current) clearTimeout(timer.current)
        },
        [],
    )
    const refresh = () => {
        if (timer.current) return
        timer.current = setTimeout(() => {
            timer.current = null
            void queryClient.invalidateQueries({ queryKey: campaignReportKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: ["campaigns", slug, "clients"] })
        }, REALTIME_THROTTLE_MS)
    }
    useCompanyRealtime({ "campaign-updated": refresh, "lead-created": refresh, "lead-moved": refresh, "lead-assigned": refresh, "lead-updated": refresh })
}
