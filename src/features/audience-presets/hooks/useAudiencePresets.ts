"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { AUDIENCE_PRESETS_EVENT } from "../constants"
import type { AudiencePresetData } from "../schemas"
import type { AudiencePresetDto } from "../types"

export const audiencePresetKeys = { all: (slug: string) => ["audience-presets", slug] as const }

const path = (slug: string) => `/${slug}/settings/audience-presets`

/** Públicos prontos da empresa (Configurações › Públicos prontos, #197). */
export function useAudiencePresets(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: audiencePresetKeys.all(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<AudiencePresetDto[]>>(path(slug))).data),
        enabled: Boolean(slug) && enabled,
        staleTime: 60_000,
    })
}

/** Tempo real: outra pessoa alterou os públicos prontos → a lista refaz. */
export function useAudiencePresetsRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({ [AUDIENCE_PRESETS_EVENT]: () => void queryClient.invalidateQueries({ queryKey: audiencePresetKeys.all(slug) }) })
}

type SaveInput = { id: string | null; data: Partial<AudiencePresetData>; successMessage: string }

/** Cria (POST) ou altera (PATCH) com resposta otimista na lista e reversão se falhar. */
export function useSaveAudiencePreset() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = audiencePresetKeys.all(slug)
    return useMutation({
        mutationFn: async ({ id, data }: SaveInput) => unwrapApi((id ? await api.patch<ApiResponse<AudiencePresetDto>>(`${path(slug)}/${id}`, data) : await api.post<ApiResponse<AudiencePresetDto>>(path(slug), data)).data),
        onMutate: async ({ id, data }) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<AudiencePresetDto[]>(key)
            if (previous) {
                queryClient.setQueryData<AudiencePresetDto[]>(
                    key,
                    id
                        ? previous.map((item) => (item.id === id ? { ...item, ...data, descricao: data.descricao ?? item.descricao } : item))
                        : [...previous, { id: `novo-${Date.now()}`, nome: data.nome ?? "", descricao: data.descricao ?? "", icone: data.icone ?? "users", filtros: data.filtros ?? {}, ativo: data.ativo ?? true, padrao: false }],
                )
            }
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar o público pronto."))
        },
        onSuccess: (_saved, { successMessage }) => toast.success(successMessage),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
    })
}

/** Reordenar com resposta otimista: a lista muda na hora e volta, com toast, se o servidor recusar. */
export function useReorderAudiencePresets() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = audiencePresetKeys.all(slug)
    return useMutation({
        mutationFn: async (ids: string[]) => unwrapApi((await api.put<ApiResponse<AudiencePresetDto[]>>(`${path(slug)}/reorder`, { ids })).data),
        onMutate: async (ids) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<AudiencePresetDto[]>(key)
            if (previous) {
                const byId = new Map(previous.map((item) => [item.id, item]))
                queryClient.setQueryData<AudiencePresetDto[]>(key, ids.map((id) => byId.get(id)).filter((item): item is AudiencePresetDto => Boolean(item)))
            }
            return { previous }
        },
        onError: (error, _ids, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível reordenar os públicos prontos."))
        },
        onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
    })
}
