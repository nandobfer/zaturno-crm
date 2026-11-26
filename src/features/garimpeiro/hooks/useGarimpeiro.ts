"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { GARIMPEIRO_MEMORIES_EVENT, GARIMPEIRO_REASONS_EVENT, GARIMPEIRO_SETTINGS_EVENT } from "../constants"
import type { CriterionInput, CriterionPatch, GarimpeiroSettingsPatch, ReasonInput } from "../schemas"
import type { GarimpeiroDisqualifiedDto, GarimpeiroReasonDto, GarimpeiroSettingsDto } from "../types"
import { garimpeiroKeys } from "./keys"

/** Configurações › Agente Garimpeiro (ZC-50): leitura, gravações (otimistas onde o efeito é imediato) e tempo real. */

export function useGarimpeiroSettings(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: garimpeiroKeys.settings(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<GarimpeiroSettingsDto>>(`/${slug}/settings/garimpeiro`)).data),
        enabled: Boolean(slug) && enabled,
    })
}

function useSettingsMutation<TInput>(request: (slug: string, input: TInput) => Promise<GarimpeiroSettingsDto>, success: string | ((saved: GarimpeiroSettingsDto, input: TInput) => string), optimistic?: (current: GarimpeiroSettingsDto, input: TInput) => GarimpeiroSettingsDto) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = garimpeiroKeys.settings(slug)
    return useMutation({
        mutationFn: (input: TInput) => request(slug, input),
        onMutate: async (input) => {
            if (!optimistic) return { previous: undefined }
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<GarimpeiroSettingsDto>(key)
            if (previous) queryClient.setQueryData<GarimpeiroSettingsDto>(key, optimistic(previous, input))
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar o Agente Garimpeiro."))
        },
        onSuccess: (saved, input) => {
            queryClient.setQueryData(key, saved)
            toast.success(typeof success === "string" ? success : success(saved, input))
        },
    })
}

const put = async (url: string, method: "patch" | "post" | "put" | "delete", body?: unknown) => unwrapApi((await api.request<ApiResponse<GarimpeiroSettingsDto>>({ url, method, data: body })).data)

export const useSaveGarimpeiroSettings = () => useSettingsMutation<GarimpeiroSettingsPatch>((slug, input) => put(`/${slug}/settings/garimpeiro`, "patch", input), "Configuração do Agente Garimpeiro salva")

export const useToggleGarimpeiro = () =>
    useSettingsMutation<{ ativo: boolean }>(
        (slug, input) => put(`/${slug}/settings/garimpeiro/toggle`, "post", input),
        (saved) => (saved.ativo ? "Agente Garimpeiro ligado: começa no próximo ciclo" : "Agente Garimpeiro desligado nesta empresa"),
        (current, input) => ({ ...current, ativo: input.ativo }),
    )

export const useCreateCriterion = () => useSettingsMutation<CriterionInput>((slug, input) => put(`/${slug}/settings/garimpeiro/criteria`, "post", input), "Critério cadastrado")

export const useUpdateCriterion = () =>
    useSettingsMutation<{ id: string; patch: CriterionPatch }>(
        (slug, { id, patch }) => put(`/${slug}/settings/garimpeiro/criteria/${id}`, "patch", patch),
        (_saved, { patch }) => (patch.arquivado === true ? "Critério arquivado" : patch.arquivado === false ? "Critério reativado" : "Critério salvo"),
        (current, { id, patch }) => ({ ...current, criterios: current.criterios.map((item) => (item.id === id ? { ...item, ...patch, descricao: patch.descricao ?? item.descricao } : item)) }),
    )

export const useDeleteCriterion = () =>
    useSettingsMutation<string>(
        (slug, id) => put(`/${slug}/settings/garimpeiro/criteria/${id}`, "delete"),
        "Critério excluído",
        (current, id) => ({ ...current, criterios: current.criterios.filter((item) => item.id !== id) }),
    )

export const useReorderCriteria = () =>
    useSettingsMutation<string[]>(
        (slug, ids) => put(`/${slug}/settings/garimpeiro/criteria/order`, "put", { ids }),
        "Ordem dos critérios salva",
        (current, ids) => ({ ...current, criterios: ids.map((id) => current.criterios.find((item) => item.id === id)!).filter(Boolean) }),
    )

export function useGarimpeiroReasons(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: garimpeiroKeys.reasons(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<GarimpeiroReasonDto[]>>(`/${slug}/settings/garimpeiro/reasons`, { params: { arquivados: 1 } })).data),
        enabled: Boolean(slug) && enabled,
    })
}

/** Arquivar/reativar com resposta otimista (o motivo muda de grupo na hora; volta se falhar). */
export function useArchiveReason() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = garimpeiroKeys.reasons(slug)
    return useMutation({
        mutationFn: async ({ id, arquivado }: { id: string; arquivado: boolean }) => unwrapApi((await api.patch<ApiResponse<GarimpeiroReasonDto[]>>(`/${slug}/settings/garimpeiro/reasons/${id}`, { arquivado })).data),
        onMutate: async ({ id, arquivado }) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<GarimpeiroReasonDto[]>(key)
            if (previous) queryClient.setQueryData<GarimpeiroReasonDto[]>(key, previous.map((item) => (item.id === id ? { ...item, arquivado } : item)))
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível alterar o motivo."))
        },
        onSuccess: (reasons, { arquivado }) => {
            queryClient.setQueryData(key, reasons)
            void queryClient.invalidateQueries({ queryKey: garimpeiroKeys.disqualifyOptions(slug) })
            toast.success(arquivado ? "Motivo arquivado: o agente deixa de usá-lo" : "Motivo reativado")
        },
    })
}

/**
 * Cadastrar e editar o texto do motivo (ZC-52): sem otimismo (o formulário inline é o feedback imediato). O erro fica
 * com o formulário: o texto repetido aparece sob o campo e os demais viram toast (`toastFormError`).
 */
function useReasonMutation<TInput>(request: (slug: string, input: TInput) => Promise<GarimpeiroReasonDto[]>, success: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (input: TInput) => request(slug, input),
        onSuccess: (reasons) => {
            queryClient.setQueryData(garimpeiroKeys.reasons(slug), reasons)
            void queryClient.invalidateQueries({ queryKey: garimpeiroKeys.disqualifyOptions(slug) })
            void queryClient.invalidateQueries({ queryKey: garimpeiroKeys.disqualified(slug) })
            toast.success(success)
        },
    })
}

const reasonsRequest = async (url: string, method: "post" | "patch", body: unknown) => unwrapApi((await api.request<ApiResponse<GarimpeiroReasonDto[]>>({ url, method, data: body })).data)

export const useCreateReason = () => useReasonMutation<ReasonInput>((slug, input) => reasonsRequest(`/${slug}/settings/garimpeiro/reasons`, "post", input), "Motivo cadastrado: o agente passa a evitar empresas assim")

export const useUpdateReason = () => useReasonMutation<{ id: string; texto: string }>((slug, { id, texto }) => reasonsRequest(`/${slug}/settings/garimpeiro/reasons/${id}`, "patch", { texto }), "Motivo salvo")

/** Toast de erro do cadastro/edição de motivo quando o formulário não mostrou o erro no campo. */
export const toastFormError = (error: unknown, fallback: string) => toast.error(apiErrorMessage(error, fallback))

export function useGarimpeiroDisqualified(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: garimpeiroKeys.disqualified(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<{ items: GarimpeiroDisqualifiedDto[]; total: number }>>(`/${slug}/settings/garimpeiro/disqualified`)).data),
        enabled: Boolean(slug) && enabled,
    })
}

/** Tempo real da aba da empresa: configuração, motivos e desqualificados (as execuções têm o próprio). */
export function useGarimpeiroRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        [GARIMPEIRO_SETTINGS_EVENT]: () => void queryClient.invalidateQueries({ queryKey: garimpeiroKeys.settings(slug) }),
        [GARIMPEIRO_REASONS_EVENT]: () => {
            void queryClient.invalidateQueries({ queryKey: garimpeiroKeys.reasons(slug) })
            void queryClient.invalidateQueries({ queryKey: garimpeiroKeys.disqualified(slug) })
            void queryClient.invalidateQueries({ queryKey: garimpeiroKeys.disqualifyOptions(slug) })
        },
        [GARIMPEIRO_MEMORIES_EVENT]: () => undefined,
    })
}
