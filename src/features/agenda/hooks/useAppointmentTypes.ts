"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { APPOINTMENT_TYPES_EVENT } from "../constants"
import type { AppointmentTypeUpdateData } from "../schemas"
import type { AppointmentTypeDto } from "../types"
import { appointmentKeys } from "./useAppointments"

export const appointmentTypeKeys = { all: (slug: string) => ["appointment-types", slug] as const }

/** Tipos de compromisso (fixos + da empresa): Configurações › Carteira e o formulário de compromisso. */
export function useAppointmentTypes(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: appointmentTypeKeys.all(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<AppointmentTypeDto[]>>(`/${slug}/settings/appointment-types`)).data),
        enabled: Boolean(slug) && enabled,
        staleTime: 60_000,
    })
}

/** Tempo real: outra pessoa alterou os tipos → a lista e os compromissos (nome e cor) refazem. */
export function useAppointmentTypesRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        [APPOINTMENT_TYPES_EVENT]: () => {
            void queryClient.invalidateQueries({ queryKey: appointmentTypeKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.all(slug) })
        },
    })
}

type SaveInput = { id: string | null; data: AppointmentTypeUpdateData; successMessage: string }

/** Cria (POST) ou altera (PATCH) com resposta otimista na lista e reversão se falhar. */
export function useSaveAppointmentType() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = appointmentTypeKeys.all(slug)
    return useMutation({
        mutationFn: async ({ id, data }: SaveInput) =>
            unwrapApi(
                (id
                    ? await api.patch<ApiResponse<AppointmentTypeDto>>(`/${slug}/settings/appointment-types/${id}`, data)
                    : await api.post<ApiResponse<AppointmentTypeDto>>(`/${slug}/settings/appointment-types`, data)
                ).data,
            ),
        onMutate: async ({ id, data }) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<AppointmentTypeDto[]>(key)
            if (previous) {
                queryClient.setQueryData<AppointmentTypeDto[]>(
                    key,
                    id
                        ? previous.map((item) => (item.id === id ? ({ ...item, ...data } as AppointmentTypeDto) : item))
                        : [...previous, { id: `novo-${Date.now()}`, nome: data.nome ?? "", cor: (data.cor ?? "cinza") as AppointmentTypeDto["cor"], ativo: data.ativo ?? true, fixo: false, emDesenvolvimento: false, dependencia: null }],
                )
            }
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar o tipo de compromisso."))
        },
        onSuccess: (_saved, { successMessage }) => toast.success(successMessage),
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: key })
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.all(slug) })
        },
    })
}
