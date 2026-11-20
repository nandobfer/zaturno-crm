"use client"

import { useMemo } from "react"
import { useRouter } from "next/navigation"
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { userChannel } from "@/lib/pusher/channel-names"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { portfolioKeys } from "@/features/portfolio/hooks/usePortfolio"
import { appointmentKeys } from "@/features/agenda/hooks/useAppointments"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { VISIT_REMINDER_EVENT, VISIT_REMINDER_TEXT, VISIT_SETTINGS_EVENT, VISITS_EVENT, type VisibleVisitStatus, type VisitResult, type VisitView } from "../constants"
import type { ClientVisitSummaryDto, CurrentVisitResponse, VisitConfigDto, VisitDto, VisitListResponse, VisitProposalOptionDto } from "../types"

/** Leitura das visitas (issue #51) e o tempo real. */

export const VISITS_PAGE_SIZE = 30

export interface VisitFilters {
    visao: VisitView
    vendedor: string[]
    de?: string
    ate?: string
    resultado: VisitResult[]
    status: VisibleVisitStatus[]
    clientId?: string
}

export const visitKeys = {
    all: (slug: string) => ["visits", slug] as const,
    config: (slug: string) => ["visits", slug, "config"] as const,
    current: (slug: string) => ["visits", slug, "current"] as const,
    list: (slug: string, filters: VisitFilters) => ["visits", slug, "list", filters] as const,
    detail: (slug: string, id: string) => ["visits", slug, "detail", id] as const,
    proposals: (slug: string, id: string) => ["visits", slug, "proposals", id] as const,
    client: (slug: string, clientId: string) => ["visits", slug, "client", clientId] as const,
}

/** Configuração de quem visita (ligado, raio, ciclo, motivos e formulário). */
export function useVisitConfig() {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    return useQuery({
        queryKey: visitKeys.config(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<VisitConfigDto>>(`/${slug}/visits/config`)).data),
        enabled: Boolean(slug) && can("visits.view"),
        staleTime: 60_000,
    })
}

/**
 * Pode fazer check-in agora: Visitas ligado, `visits.checkin` e não está "visualizando como" outra pessoa
 * (o servidor recusa também).
 */
export function useCanCheckIn(): boolean {
    const { can, simulacao } = usePermissions()
    const config = useVisitConfig()
    return Boolean(config.data?.ativo) && can("visits.checkin") && !simulacao
}

export function useCurrentVisit() {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    return useQuery({
        queryKey: visitKeys.current(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CurrentVisitResponse>>(`/${slug}/visits/current`)).data),
        enabled: Boolean(slug) && can("visits.checkin"),
    })
}

export function useVisits(filters: VisitFilters, enabled = true) {
    const slug = useCompanySlug()
    return useInfiniteQuery({
        queryKey: visitKeys.list(slug, filters),
        initialPageParam: 0,
        queryFn: async ({ pageParam }) =>
            unwrapApi(
                (
                    await api.get<ApiResponse<VisitListResponse>>(`/${slug}/visits`, {
                        params: {
                            visao: filters.visao,
                            vendedor: filters.visao === "equipe" && filters.vendedor.length ? filters.vendedor.join(",") : undefined,
                            de: filters.de,
                            ate: filters.ate,
                            resultado: filters.resultado.length ? filters.resultado.join(",") : undefined,
                            status: filters.status.length ? filters.status.join(",") : undefined,
                            clientId: filters.clientId,
                            offset: pageParam,
                            limit: VISITS_PAGE_SIZE,
                        },
                    })
                ).data,
            ),
        getNextPageParam: (last) => last.nextOffset ?? undefined,
        placeholderData: keepPreviousData,
        enabled: enabled && Boolean(slug),
    })
}

export function useVisit(id: string | null) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: visitKeys.detail(slug, id ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<VisitDto>>(`/${slug}/visits/${id}`)).data),
        enabled: Boolean(slug && id),
    })
}

export function useVisitProposals(id: string | null, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: visitKeys.proposals(slug, id ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<VisitProposalOptionDto[]>>(`/${slug}/visits/${id}/proposals`)).data),
        enabled: enabled && Boolean(slug && id),
    })
}

/** Localização e ciclo de visita do cliente (ficha). */
export function useClientVisitSummary(clientId: string, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: visitKeys.client(slug, clientId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ClientVisitSummaryDto>>(`/${slug}/clients/${clientId}/location`)).data),
        enabled: enabled && Boolean(slug && clientId),
    })
}

/** Refaz tudo que mostra visitas (listas, visita em andamento, carteira, Meu dia e Agenda). */
export function useRefreshVisits() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return () => {
        void queryClient.invalidateQueries({ queryKey: visitKeys.all(slug) })
        void queryClient.invalidateQueries({ queryKey: portfolioKeys.all(slug) })
        void queryClient.invalidateQueries({ queryKey: appointmentKeys.all(slug) })
    }
}

/** Tempo real: visitas mudaram (check-in, check-out, fechamento, Agenda) ou a configuração de Visitas mudou. */
export function useVisitsRealtime() {
    const refresh = useRefreshVisits()
    useCompanyRealtime({ [VISITS_EVENT]: refresh, [VISIT_SETTINGS_EVENT]: refresh })
}

/**
 * Canal pessoal (no `CompanyShell`): as próprias visitas (inclusive as que a pessoa não vê pela filial) e o
 * lembrete da visita esquecida ("Sua visita em {cliente} ainda está aberta. Faça o check-out.").
 */
export function useVisitNotifications() {
    const slug = useCompanySlug()
    const router = useRouter()
    const refresh = useRefreshVisits()
    const { data: me } = useCurrentUser()
    const companyId = me?.empresas.find((item) => item.slug === slug)?.id ?? null
    const myId = me?._id ?? null
    const channels = useMemo(() => (myId ? [userChannel(myId)] : []), [myId])
    useCompanyRealtime(
        {
            [VISITS_EVENT]: refresh,
            [VISIT_REMINDER_EVENT]: (payload) => {
                if (payload.companyId !== companyId) return
                refresh()
                const cliente = typeof payload.clientNome === "string" ? payload.clientNome : "cliente"
                toast.warning(VISIT_REMINDER_TEXT(cliente), { action: { label: "Abrir o Meu dia", onClick: () => router.push(`/${slug}/meu-dia`) } })
            },
        },
        channels,
    )
}
