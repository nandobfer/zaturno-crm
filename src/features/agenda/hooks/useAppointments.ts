"use client"

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { portfolioKeys } from "@/features/portfolio/hooks/usePortfolio"
import { APPOINTMENTS_EVENT, type AgendaView } from "../constants"
import type { AppointmentListResponse } from "../types"

export interface AppointmentFilters {
    visao: AgendaView
    vendedor: string[]
    /** Período (`YYYY-MM-DD`), inclusivo. */
    de?: string
    ate?: string
    clientId?: string
    /** Só os próximos (a ficha do cliente). */
    proximos?: boolean
}

export const appointmentKeys = {
    all: (slug: string) => ["appointments", slug] as const,
    list: (slug: string, filters: AppointmentFilters) => ["appointments", slug, "list", filters] as const,
}

export function useAppointments(filters: AppointmentFilters, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: appointmentKeys.list(slug, filters),
        queryFn: async () =>
            unwrapApi(
                (
                    await api.get<ApiResponse<AppointmentListResponse>>(`/${slug}/appointments`, {
                        params: {
                            visao: filters.visao,
                            vendedor: filters.visao === "equipe" && filters.vendedor.length ? filters.vendedor.join(",") : undefined,
                            de: filters.de,
                            ate: filters.ate,
                            clientId: filters.clientId,
                            proximos: filters.proximos ? "1" : undefined,
                        },
                    })
                ).data,
            ),
        placeholderData: keepPreviousData,
        enabled: enabled && Boolean(slug),
    })
}

/** Tempo real: compromisso criado, reagendado ou cancelado por outra pessoa → a Agenda e a carteira refazem. */
export function useAgendaRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        [APPOINTMENTS_EVENT]: () => {
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: portfolioKeys.all(slug) })
        },
    })
}
