"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { GOAL_TYPES_EVENT } from "../constants"
import type { GoalTypeData } from "../schemas"
import type { GoalTypeDto } from "../types"

export const goalTypeKeys = { all: (slug: string) => ["goal-types", slug] as const }

/** Tipos de meta da empresa (Configurações › Metas e etapa Segmento da campanha). */
export function useGoalTypes(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: goalTypeKeys.all(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<GoalTypeDto[]>>(`/${slug}/settings/goal-types`)).data),
        enabled: Boolean(slug) && enabled,
        staleTime: 60_000,
    })
}

/** Tempo real: outra pessoa alterou os tipos de meta → a lista refaz. */
export function useGoalTypesRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({ [GOAL_TYPES_EVENT]: () => void queryClient.invalidateQueries({ queryKey: goalTypeKeys.all(slug) }) })
}

type SaveInput = { id: string | null; data: Partial<GoalTypeData>; successMessage: string }

/** Cria (POST) ou altera (PATCH) com resposta otimista na lista e reversão se falhar. */
export function useSaveGoalType() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = goalTypeKeys.all(slug)
    return useMutation({
        mutationFn: async ({ id, data }: SaveInput) =>
            unwrapApi((id ? await api.patch<ApiResponse<GoalTypeDto>>(`/${slug}/settings/goal-types/${id}`, data) : await api.post<ApiResponse<GoalTypeDto>>(`/${slug}/settings/goal-types`, data)).data),
        onMutate: async ({ id, data }) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<GoalTypeDto[]>(key)
            if (previous) {
                queryClient.setQueryData<GoalTypeDto[]>(
                    key,
                    id
                        ? previous.map((item) => (item.id === id ? { ...item, ...data, tipoValor: item.padrao ? item.tipoValor : (data.tipoValor ?? item.tipoValor) } : item))
                        : [...previous, { id: `novo-${Date.now()}`, nome: data.nome ?? "", tipoValor: data.tipoValor ?? "numero", metrica: null, ativo: data.ativo ?? true, padrao: false }],
                )
            }
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar o tipo de meta."))
        },
        onSuccess: (_saved, { successMessage }) => toast.success(successMessage),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
    })
}
