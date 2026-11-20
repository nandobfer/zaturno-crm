"use client"

import { useEffect, useRef } from "react"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse, PaginatedResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { HANDOFF_REASONS, SEGMENTS, type HandoffReason, type Segment } from "@/features/sales-agent/constants"
import type { AgentSessionDto } from "@/features/sales-agent/types"
import { AGENT_DESTINATIONS, AGENT_GROUPS, AGENT_QUOTE_FILTERS } from "../schemas"
import type { SalesAgentDashboardDto } from "../types"
import { dashboardParams, type DashboardFilters } from "./useDashboardFilters"

/** Filtros próprios da aba "Agente Vendedor", na URL junto com os do dashboard. */
export interface AgentFilters {
    motivo: "" | HandoffReason
    destino: "" | (typeof AGENT_DESTINATIONS)[number]
    cotacao: "" | (typeof AGENT_QUOTE_FILTERS)[number]
    segmento: "" | Segment
    grupo: "" | (typeof AGENT_GROUPS)[number]
}

export const DEFAULT_AGENT_FILTERS: AgentFilters = { motivo: "", destino: "", cotacao: "", segmento: "", grupo: "" }

const SCHEMA: UrlFilterSchema<AgentFilters> = {
    motivo: urlFilterCodecs.string(["", ...HANDOFF_REASONS] as const),
    destino: urlFilterCodecs.string(["", ...AGENT_DESTINATIONS] as const),
    cotacao: urlFilterCodecs.string(["", ...AGENT_QUOTE_FILTERS] as const),
    segmento: urlFilterCodecs.string(["", ...SEGMENTS] as const),
    grupo: urlFilterCodecs.string(["", ...AGENT_GROUPS] as const),
}

export function useAgentFilters() {
    return useUrlFilters(DEFAULT_AGENT_FILTERS, SCHEMA)
}

export const hasAgentFilters = (filters: AgentFilters) => Object.values(filters).some(Boolean)

export function salesAgentParams(dashboard: DashboardFilters, agent: AgentFilters): Record<string, string | undefined> {
    return {
        ...dashboardParams(dashboard),
        motivo: agent.motivo || undefined,
        destino: agent.destino || undefined,
        cotacao: agent.cotacao || undefined,
        segmento: agent.segmento || undefined,
        grupo: agent.grupo || undefined,
    }
}

export const salesAgentKeys = {
    all: (slug: string) => ["dashboard", slug, "sales-agent"] as const,
    data: (slug: string, dashboard: DashboardFilters, agent: AgentFilters) => ["dashboard", slug, "sales-agent", "blocks", dashboard, agent] as const,
    sessions: (slug: string, dashboard: DashboardFilters, agent: AgentFilters, page: number) => ["dashboard", slug, "sales-agent", "sessions", dashboard, agent, page] as const,
}

export function useSalesAgentDashboard(dashboard: DashboardFilters, agent: AgentFilters) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: salesAgentKeys.data(slug, dashboard, agent),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<SalesAgentDashboardDto>>(`/${slug}/dashboard/sales-agent`, { params: salesAgentParams(dashboard, agent) })).data),
        placeholderData: keepPreviousData,
        enabled: Boolean(slug),
    })
}

export const SESSIONS_PAGE_SIZE = 50

export function useSalesAgentSessions(dashboard: DashboardFilters, agent: AgentFilters, page: number) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: salesAgentKeys.sessions(slug, dashboard, agent, page),
        queryFn: async () => (await api.get<PaginatedResponse<AgentSessionDto>>(`/${slug}/dashboard/sales-agent/sessions`, { params: { ...salesAgentParams(dashboard, agent), page: String(page), limit: String(SESSIONS_PAGE_SIZE) } })).data,
        placeholderData: keepPreviousData,
        enabled: Boolean(slug),
    })
}

const REALTIME_THROTTLE_MS = 5_000

/**
 * Tempo real: atendimentos que abrem, passam ou encerram publicam `conversation-updated`; a
 * conversão chega como movimento do lead. No máximo uma atualização a cada 5 s.
 */
export function useSalesAgentRealtime() {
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
            void queryClient.invalidateQueries({ queryKey: salesAgentKeys.all(slug) })
        }, REALTIME_THROTTLE_MS)
    }
    useCompanyRealtime({ "conversation-updated": refresh, "conversation-taken": refresh, "lead-moved": refresh, "dashboard-settings-updated": refresh })
}
