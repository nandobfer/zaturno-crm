"use client"

import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { portfolioKeys } from "@/features/portfolio/hooks/usePortfolio"
import type { AppointmentData, AppointmentRescheduleData, AppointmentUpdateData } from "../schemas"
import type { AppointmentDto, AppointmentListResponse } from "../types"
import { brasiliaInstant } from "../utils/brasilia-time"
import { appointmentKeys } from "./useAppointments"

export const RESCHEDULE_FAILED_MESSAGE = "Não foi possível reagendar. Tente de novo."

type Snapshot = Array<[QueryKey, AppointmentListResponse | undefined]>

/** Aplica `change` ao compromisso em todas as listas em cache (resposta otimista). */
export function patchAppointmentInLists(data: AppointmentListResponse | undefined, id: string, change: (item: AppointmentDto) => AppointmentDto | null): AppointmentListResponse | undefined {
    if (!data) return data
    return { ...data, items: data.items.flatMap((item) => (item.id === id ? [change(item)].filter((next): next is AppointmentDto => next !== null) : [item])) }
}

function useAppointmentCache() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = appointmentKeys.all(slug)
    return {
        slug,
        async optimistic(id: string, change: (item: AppointmentDto) => AppointmentDto | null): Promise<{ snapshot: Snapshot }> {
            await queryClient.cancelQueries({ queryKey: key })
            const snapshot: Snapshot = queryClient.getQueriesData<AppointmentListResponse>({ queryKey: key })
            for (const [queryKey, data] of snapshot) queryClient.setQueryData(queryKey, patchAppointmentInLists(data, id, change))
            return { snapshot }
        },
        rollback(snapshot: Snapshot | undefined) {
            for (const [queryKey, data] of snapshot ?? []) queryClient.setQueryData(queryKey, data)
        },
        refresh() {
            void queryClient.invalidateQueries({ queryKey: key })
            void queryClient.invalidateQueries({ queryKey: portfolioKeys.all(slug) })
        },
    }
}

export function useCreateAppointment() {
    const cache = useAppointmentCache()
    return useMutation({
        mutationFn: async (data: AppointmentData) => unwrapApi((await api.post<ApiResponse<AppointmentDto>>(`/${cache.slug}/appointments`, data)).data),
        onSuccess: (item) => toast.success(item.historico.some((entry) => entry.tipo === "repassado") ? `Compromisso agendado para ${item.responsavelNome ?? "o vendedor"}` : "Compromisso agendado"),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível agendar o compromisso.")),
        onSettled: () => cache.refresh(),
    })
}

export function useUpdateAppointment() {
    const cache = useAppointmentCache()
    return useMutation({
        mutationFn: async ({ id, data }: { id: string; data: AppointmentUpdateData }) => unwrapApi((await api.patch<ApiResponse<AppointmentDto>>(`/${cache.slug}/appointments/${id}`, data)).data),
        onSuccess: () => toast.success("Compromisso atualizado"),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar o compromisso.")),
        onSettled: () => cache.refresh(),
    })
}

/**
 * Arrastar para outro horário: o bloco fica no lugar novo na hora; se não for possível gravar, ele
 * volta ao lugar (animado pela Agenda) com o aviso "Não foi possível reagendar. Tente de novo.".
 */
export function useRescheduleAppointment() {
    const cache = useAppointmentCache()
    return useMutation({
        mutationFn: async ({ item, data }: { item: AppointmentDto; data: AppointmentRescheduleData }) =>
            unwrapApi((await api.post<ApiResponse<AppointmentDto>>(`/${cache.slug}/appointments/${item.id}/reschedule`, data)).data),
        onMutate: ({ item, data }) =>
            cache.optimistic(item.id, (current) => ({
                ...current,
                ...data,
                inicioEm: brasiliaInstant(data.data, data.inicio).toISOString(),
                fimEm: brasiliaInstant(data.data, data.fim).toISOString(),
            })),
        onError: (_error, _input, context) => {
            cache.rollback(context?.snapshot)
            toast.error(RESCHEDULE_FAILED_MESSAGE)
        },
        onSettled: () => cache.refresh(),
    })
}

export function useCancelAppointment() {
    const cache = useAppointmentCache()
    return useMutation({
        mutationFn: async ({ item, motivo }: { item: AppointmentDto; motivo?: string }) => unwrapApi((await api.post<ApiResponse<AppointmentDto>>(`/${cache.slug}/appointments/${item.id}/cancel`, { motivo })).data),
        onMutate: ({ item }) => cache.optimistic(item.id, () => null),
        onError: (error, _input, context) => {
            cache.rollback(context?.snapshot)
            toast.error(apiErrorMessage(error, "Não foi possível cancelar o compromisso."))
        },
        onSuccess: () => toast.success("Compromisso cancelado"),
        onSettled: () => cache.refresh(),
    })
}

export function useReassignAppointment() {
    const cache = useAppointmentCache()
    return useMutation({
        mutationFn: async ({ item, responsavelId }: { item: AppointmentDto; responsavelId: string; responsavelNome: string | null }) =>
            unwrapApi((await api.post<ApiResponse<AppointmentDto>>(`/${cache.slug}/appointments/${item.id}/reassign`, { responsavelId })).data),
        onMutate: ({ item, responsavelId, responsavelNome }) => cache.optimistic(item.id, (current) => ({ ...current, responsavelId, responsavelNome })),
        onError: (error, _input, context) => {
            cache.rollback(context?.snapshot)
            toast.error(apiErrorMessage(error, "Não foi possível repassar o compromisso."))
        },
        onSuccess: (item) => toast.success(`Compromisso repassado para ${item.responsavelNome ?? "o vendedor"}`),
        onSettled: () => cache.refresh(),
    })
}
