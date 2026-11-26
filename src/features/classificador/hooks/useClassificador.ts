"use client"

import { useEffect, useState } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorCode, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { DISABLED_MESSAGE, ENABLED_MESSAGE, CLASSIFICADOR_AFFINITIES_EVENT, CLASSIFICADOR_CLASSIFIED_EVENT, CLASSIFICADOR_SETTINGS_EVENT } from "../constants"
import type { AffinityInput, PreviewInput, SettingsPatch } from "../schemas"
import type { AffinityDto, ClassificadorSettingsDto, ClassificadorStatusDto, ClassificadorSuggestionDto, PreviewDto } from "../types"

/** Consultas e mutações do Agente Classificador na empresa da rota. */

export const classificadorKeys = {
    all: (slug: string) => ["classificador", slug] as const,
    status: (slug: string) => ["classificador", slug, "status"] as const,
    settings: (slug: string) => ["classificador", slug, "settings"] as const,
    preview: (slug: string, draft: string) => ["classificador", slug, "preview", draft] as const,
    affinities: (slug: string) => ["classificador", slug, "affinities"] as const,
}

/** Ligado, classes e pares ativos (menu, clientes, carteira e segmento). */
export function useClassificadorStatus() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: classificadorKeys.status(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ClassificadorStatusDto>>(`/${slug}/classificador/status`)).data),
        enabled: Boolean(slug),
        staleTime: 60_000,
    })
}

export function useClassificadorSettings() {
    const slug = useCompanySlug()
    return useQuery({ queryKey: classificadorKeys.settings(slug), queryFn: async () => unwrapApi((await api.get<ApiResponse<ClassificadorSettingsDto>>(`/${slug}/settings/classificador`)).data), enabled: Boolean(slug) })
}

function useSettingsMutation<TInput>(path: string, method: "patch" | "post", success?: (data: ClassificadorSettingsDto, input: TInput) => string | null) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: TInput) => unwrapApi((await api[method]<ApiResponse<ClassificadorSettingsDto>>(`/${slug}/settings/classificador${path}`, input)).data),
        onSuccess: (data, input) => {
            queryClient.setQueryData(classificadorKeys.settings(slug), data)
            void queryClient.invalidateQueries({ queryKey: classificadorKeys.status(slug) })
            const message = success?.(data, input)
            if (message) toast.success(message)
        },
    })
}

/** Salva uma ou mais seções; 409 `CLASS_IN_USE` fica para a tela confirmar. */
export function useSaveClassificador() {
    return useSettingsMutation<SettingsPatch>("", "patch", () => "Configuração do Classificador salva")
}

export function useToggleClassificador() {
    return useSettingsMutation<{ ativo: boolean }>("/toggle", "post", (_data, input) => (input.ativo ? ENABLED_MESSAGE : DISABLED_MESSAGE))
}

export function useSuggestWeights() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<ClassificadorSuggestionDto>>(`/${slug}/settings/classificador/suggest-weights`)).data),
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: classificadorKeys.settings(slug) }),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível sugerir pesos e cortes.")),
    })
}

const DEBOUNCE_MS = 500

/** Prévia com a configuração em edição (debounce); nada é gravado. */
export function useClassificadorPreview(draft: PreviewInput | null) {
    const slug = useCompanySlug()
    const serialized = JSON.stringify(draft)
    const [debounced, setDebounced] = useState(serialized)
    useEffect(() => {
        const timer = setTimeout(() => setDebounced(serialized), DEBOUNCE_MS)
        return () => clearTimeout(timer)
    }, [serialized])
    return useQuery({
        queryKey: classificadorKeys.preview(slug, debounced),
        queryFn: async () => unwrapApi((await api.post<ApiResponse<PreviewDto>>(`/${slug}/settings/classificador/preview`, JSON.parse(debounced))).data),
        enabled: Boolean(slug) && debounced !== "null",
        placeholderData: keepPreviousData,
        staleTime: 30_000,
        retry: false,
    })
}

export function useAffinities() {
    const slug = useCompanySlug()
    return useQuery({ queryKey: classificadorKeys.affinities(slug), queryFn: async () => unwrapApi((await api.get<ApiResponse<AffinityDto[]>>(`/${slug}/settings/classificador/affinities`)).data), enabled: Boolean(slug) })
}

function useAffinityMutation<TInput>(request: (slug: string, input: TInput) => Promise<{ data: ApiResponse<AffinityDto[]> }>, success: string | ((input: TInput) => string), fallback: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: TInput) => unwrapApi((await request(slug, input)).data),
        onSuccess: (data, input) => {
            queryClient.setQueryData(classificadorKeys.affinities(slug), data)
            void queryClient.invalidateQueries({ queryKey: classificadorKeys.status(slug) })
            toast.success(typeof success === "function" ? success(input) : success)
        },
        onError: (error) => toast.error(apiErrorMessage(error, fallback)),
    })
}

export const useCreateAffinity = () => useAffinityMutation<AffinityInput>((slug, input) => api.post(`/${slug}/settings/classificador/affinities`, input), "Par cadastrado e ativo", "Não foi possível cadastrar o par.")
export const useToggleAffinity = () =>
    useAffinityMutation<{ id: string; ativo: boolean }>((slug, input) => api.patch(`/${slug}/settings/classificador/affinities/${input.id}`, { ativo: input.ativo }), (input) => (input.ativo ? "Par ativado" : "Par inativado"), "Não foi possível alterar o par.")
export const useDeleteAffinity = () => useAffinityMutation<string>((slug, id) => api.delete(`/${slug}/settings/classificador/affinities/${id}`), "Par excluído", "Não foi possível excluir o par.")

export function useSuggestAffinities() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<{ sugeridos: number }>>(`/${slug}/settings/classificador/affinities/suggest`)).data),
        onSuccess: (data) => {
            void queryClient.invalidateQueries({ queryKey: classificadorKeys.affinities(slug) })
            toast.success(data.sugeridos ? `${data.sugeridos} pares sugeridos. Revise e ative os que fizerem sentido.` : "Nenhum par novo para sugerir agora.")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível sugerir produtos afins.")),
    })
}

export { apiErrorCode }

/**
 * Tempo real do Classificador (montado no `CompanyShell`): classificação concluída atualiza clientes,
 * carteira, oportunidades e campanhas; configuração e pares atualizam o próprio Classificador.
 */
export function useClassificadorRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refreshClassificador = () => void queryClient.invalidateQueries({ queryKey: classificadorKeys.all(slug) })
    useCompanyRealtime({
        [CLASSIFICADOR_CLASSIFIED_EVENT]: () => {
            refreshClassificador()
            for (const key of ["clients", "portfolio", "campaigns", "classificador-opportunities"]) void queryClient.invalidateQueries({ queryKey: [key, slug] })
        },
        // Configuração da empresa ou interruptor global: ligado/desligado muda ficha, listas e campanha.
        [CLASSIFICADOR_SETTINGS_EVENT]: () => {
            refreshClassificador()
            for (const key of ["clients", "campaigns"]) void queryClient.invalidateQueries({ queryKey: [key, slug] })
        },
        [CLASSIFICADOR_AFFINITIES_EVENT]: refreshClassificador,
    })
}
