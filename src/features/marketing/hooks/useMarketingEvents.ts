"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { APPOINTMENT_TYPES_EVENT } from "@/features/agenda/constants"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { FUNNEL_COLUMNS_EVENT } from "@/features/funnel/constants"
import { VISIT_SETTINGS_EVENT } from "@/features/visits/constants"
import type { EventCreateInput, EventUpdateData } from "../conversions/schemas"
import type { ConversionEventDto, ConversionEventsDto, ConversionEventVersionDto, EventOptionsDto } from "../conversions/types"
import { marketingKeys } from "./useMarketing"

/** Eventos comerciais da empresa (ZC-95). As chaves ficam sob `marketingKeys.all`: o tempo real do módulo já as refaz. */
export const marketingEventKeys = {
    all: (slug: string) => [...marketingKeys.all(slug), "events"] as const,
    options: (slug: string) => [...marketingKeys.all(slug), "events", "options"] as const,
    versions: (slug: string, eventId: string) => [...marketingKeys.all(slug), "events", eventId, "versions"] as const,
}

const path = (slug: string) => `/${slug}/marketing/events`

export function useConversionEvents(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: marketingEventKeys.all(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ConversionEventsDto>>(path(slug))).data),
        enabled: Boolean(slug) && enabled,
    })
}

export function useEventOptions(enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: marketingEventKeys.options(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<EventOptionsDto>>(`${path(slug)}/options`)).data),
        enabled: Boolean(slug) && enabled,
    })
}

export function useEventVersions(eventId: string) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: marketingEventKeys.versions(slug, eventId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ConversionEventVersionDto[]>>(`${path(slug)}/${eventId}/versions`)).data),
        enabled: Boolean(slug && eventId),
    })
}

function useEventMutation<TInput>(request: (base: string, input: TInput) => Promise<ConversionEventDto>) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (input: TInput) => request(path(slug), input),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: marketingEventKeys.all(slug) }),
    })
}

export const useCreateEvent = () => useEventMutation<EventCreateInput>(async (base, input) => unwrapApi((await api.post<ApiResponse<ConversionEventDto>>(base, input)).data))

export const useUpdateEvent = () =>
    useEventMutation<EventUpdateData & { id: string }>(async (base, { id, ...changes }) => unwrapApi((await api.patch<ApiResponse<ConversionEventDto>>(`${base}/${id}`, changes)).data))

/** Coluna, tipo de compromisso ou Visitas alterados: o diagnóstico dos mapeamentos muda. */
export function useEventMappingRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: marketingEventKeys.all(slug) })
    useCompanyRealtime({ [FUNNEL_COLUMNS_EVENT]: refresh, [APPOINTMENT_TYPES_EVENT]: refresh, [VISIT_SETTINGS_EVENT]: refresh })
}
