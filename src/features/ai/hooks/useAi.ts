"use client"

import { useEffect, useMemo } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { getAiProvider, transcriptionModesOf, type AiModelDto, type AiProviderId, type AiProviderStatusDto } from "@/lib/ai/providers"
import { transcriptionModelOptions, type TranscriptionModelOption } from "../utils/transcription-models"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { AI_FEATURE_LABELS, AI_FEATURE_UPDATED_EVENT, CLASSIFICADOR_AI_FEATURES, type AiFeatureId } from "../constants"
import type { AiFeatureDto, AiFeatureSettingsOf } from "../types"

export const aiKeys = {
    providers: ["ai", "providers"] as const,
    models: (provider: AiProviderId) => ["ai", "models", provider] as const,
    usage: (provider: AiProviderId) => ["ai", "usage", provider] as const,
    feature: (feature: AiFeatureId) => ["ai", "feature", feature] as const,
}

type SettingsOf<F extends AiFeatureId> = AiFeatureSettingsOf<F>

/** Seletor de modelos que geram texto (lista do provedor) ou da transcrição (`useTranscriptionModels`). */
export type AiModelKind = "text" | "transcription"

export function useAiProviderStatuses() {
    const query = useQuery({ queryKey: aiKeys.providers, queryFn: async () => unwrapApi((await api.get<ApiResponse<AiProviderStatusDto[]>>("/ai/providers/status")).data), staleTime: 60_000 })
    return { ...query, providers: query.data ?? [] }
}

export function useAiModels(provider: AiProviderId | null) {
    return useQuery({
        queryKey: aiKeys.models(provider ?? "gemini"),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<AiModelDto[]>>(`/ai/providers/${provider}/models`)).data),
        enabled: Boolean(provider),
        staleTime: 120_000,
        retry: false,
    })
}

/**
 * Modelos da transcrição em dois grupos: os de transcrição dedicada (fixos) e, se o provedor ouve
 * áudio, os modelos comuns da lista do provedor. Falha na lista do provedor não esconde os fixos.
 */
export function useTranscriptionModels(provider: AiProviderId | null) {
    const listens = Boolean(provider && transcriptionModesOf(getAiProvider(provider)).includes("arquivo"))
    const providerModels = useAiModels(listens ? provider : null)
    const data = useMemo<TranscriptionModelOption[]>(() => (provider ? transcriptionModelOptions(provider, providerModels.data ?? []) : []), [provider, providerModels.data])
    return {
        data,
        /** O provedor também oferece modelos comuns que ouvem áudio (lista que pode ser atualizada). */
        listens,
        isLoading: listens && providerModels.isLoading,
        isFetching: listens && providerModels.isFetching,
        providerError: listens && providerModels.isError ? providerModels.error : null,
    }
}

/** Atualiza a lista de modelos do provedor ignorando o cache do servidor (`?fresh=1`). */
export function useRefreshAiModels(provider: AiProviderId) {
    const queryClient = useQueryClient()
    return async () => {
        try {
            const models = unwrapApi((await api.get<ApiResponse<AiModelDto[]>>(`/ai/providers/${provider}/models`, { params: { fresh: 1 } })).data)
            queryClient.setQueryData(aiKeys.models(provider), models)
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível atualizar os modelos"))
        }
    }
}

export function useAiFeature<F extends AiFeatureId>(feature: F) {
    return useQuery({ queryKey: aiKeys.feature(feature), queryFn: async () => unwrapApi((await api.get<ApiResponse<AiFeatureDto<SettingsOf<F>>>>(`/ai/features/${feature}`)).data) })
}

/** `successMessage`: texto do toast de sucesso (padrão "{uso} salvo"), ex.: interruptores. */
export function useSaveAiFeature<F extends AiFeatureId>(feature: F, options: { successMessage?: (saved: AiFeatureDto<SettingsOf<F>>) => string } = {}) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: SettingsOf<F>) => unwrapApi((await api.put<ApiResponse<AiFeatureDto<SettingsOf<F>>>>(`/ai/features/${feature}`, input)).data),
        onSuccess: (saved) => {
            queryClient.setQueryData(aiKeys.feature(feature), saved)
            if (feature === "classificador") for (const sub of CLASSIFICADOR_AI_FEATURES) void queryClient.invalidateQueries({ queryKey: aiKeys.feature(sub) })
            // Agente Garimpeiro (ZC-50): a rotina espelhada e a disponibilidade nas telas das empresas acompanham o global.
            if (feature === "garimpeiro") void queryClient.invalidateQueries({ queryKey: ["garimpeiro-global"] })
            toast.success(options.successMessage?.(saved) ?? `${AI_FEATURE_LABELS[feature]} salvo`)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar o uso de IA")),
    })
}

/** Tempo real (canal da integração `ai`): outra pessoa salvou um uso de IA (as memórias têm o tempo real do universo). */
export function useAiFeatureRealtime() {
    const queryClient = useQueryClient()
    useEffect(() => {
        if (!isPusherClientAvailable()) return
        const name = integrationChannel("ai")
        const channel = acquireChannel(name)
        const onFeature = (payload: { feature?: AiFeatureId }) => {
            if (!payload?.feature) return
            void queryClient.invalidateQueries({ queryKey: aiKeys.feature(payload.feature) })
            // A disponibilidade dos subagentes depende do interruptor global do Classificador.
            if (payload.feature === "classificador") for (const feature of CLASSIFICADOR_AI_FEATURES) void queryClient.invalidateQueries({ queryKey: aiKeys.feature(feature) })
            if (payload.feature === "garimpeiro") void queryClient.invalidateQueries({ queryKey: ["garimpeiro-global"] })
        }
        channel.bind(AI_FEATURE_UPDATED_EVENT, onFeature)
        return () => {
            channel.unbind(AI_FEATURE_UPDATED_EVENT, onFeature)
            releaseChannel(name)
        }
    }, [queryClient])
}
