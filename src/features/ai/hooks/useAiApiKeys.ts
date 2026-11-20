"use client"

import { useEffect } from "react"
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { getAiProvider } from "@/lib/ai/providers"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { AI_PROVIDER_KEYS_UPDATED_EVENT, type AiApiKeyProviderId, type AiApiKeyRingDto, type CreateAiApiKeyInput, type UpdateAiApiKeyInput } from "../api-keys"
import { aiKeys } from "./useAi"

/** Chave do cache do chaveiro de um provedor. */
export const aiApiKeysKey = (provider: AiApiKeyProviderId) => ["ai", "api-keys", provider] as const
/** Chave comum das mutações do chaveiro (releitura única quando a última termina). */
const mutationKey = (provider: AiApiKeyProviderId) => ["ai", "api-keys", "mutation", provider] as const

const base = (provider: AiApiKeyProviderId) => `/ai/providers/${provider}/keys`

export function useAiApiKeys(provider: AiApiKeyProviderId | null) {
    return useQuery({
        queryKey: aiApiKeysKey(provider ?? "gemini"),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<AiApiKeyRingDto>>(base(provider!))).data),
        enabled: Boolean(provider),
        staleTime: 30_000,
    })
}

/** O que depende da chave em uso: o chaveiro, a situação dos provedores e a lista de modelos. */
function invalidateKeyRing(queryClient: QueryClient, provider: AiApiKeyProviderId) {
    void queryClient.invalidateQueries({ queryKey: aiApiKeysKey(provider) })
    void queryClient.invalidateQueries({ queryKey: aiKeys.providers })
    void queryClient.invalidateQueries({ queryKey: aiKeys.models(provider) })
}

/**
 * Mutações do chaveiro. O estado final vem SEMPRE do servidor: quando a última mutação em voo termina,
 * o chaveiro é relido uma única vez. Usar outra chave é otimista (a marca "Em uso" troca na hora); se
 * falhar, o toast avisa e a releitura devolve o estado real, sem restaurar uma cópia antiga.
 */
export function useAiApiKeyMutations(provider: AiApiKeyProviderId) {
    const queryClient = useQueryClient()
    const key = mutationKey(provider)
    const settle = () => {
        // `isMutating` ainda conta a mutação que está terminando.
        if (queryClient.isMutating({ mutationKey: key }) <= 1) invalidateKeyRing(queryClient, provider)
    }
    const onError = (fallback: string) => (error: unknown) => toast.error(apiErrorMessage(error, fallback))
    const name = getAiProvider(provider).name

    const create = useMutation({
        mutationKey: key,
        mutationFn: async (input: CreateAiApiKeyInput) => unwrapApi((await api.post<ApiResponse<AiApiKeyRingDto>>(base(provider), input)).data),
        onSuccess: () => toast.success(`Chave adicionada ao ${name}`),
        onError: onError("Não foi possível adicionar a chave"),
        onSettled: settle,
    })
    const update = useMutation({
        mutationKey: key,
        mutationFn: async ({ id, input }: { id: string; input: UpdateAiApiKeyInput }) => unwrapApi((await api.patch<ApiResponse<AiApiKeyRingDto>>(`${base(provider)}/${id}`, input)).data),
        onSuccess: () => toast.success("Chave atualizada"),
        onError: onError("Não foi possível atualizar a chave"),
        onSettled: settle,
    })
    const activate = useMutation({
        mutationKey: key,
        mutationFn: async (id: string) => unwrapApi((await api.post<ApiResponse<AiApiKeyRingDto>>(`${base(provider)}/${id}/activate`)).data),
        onMutate: async (id: string) => {
            await queryClient.cancelQueries({ queryKey: aiApiKeysKey(provider) })
            queryClient.setQueryData<AiApiKeyRingDto>(aiApiKeysKey(provider), (current) => (current ? { ...current, keys: current.keys.map((item) => ({ ...item, active: item.id === id })) } : current))
        },
        onSuccess: () => toast.success(`${name} passou a usar a chave escolhida`),
        onError: onError("Não foi possível trocar a chave em uso"),
        onSettled: settle,
    })
    const remove = useMutation({
        mutationKey: key,
        mutationFn: async (id: string) => unwrapApi((await api.delete<ApiResponse<AiApiKeyRingDto>>(`${base(provider)}/${id}`)).data),
        onSuccess: () => toast.success("Chave removida"),
        onError: onError("Não foi possível remover a chave"),
        onSettled: settle,
    })
    return { create, update, activate, remove }
}

/** Tempo real (canal privado da integração do provedor): outra pessoa mudou o chaveiro. */
export function useAiApiKeysRealtime(provider: AiApiKeyProviderId) {
    const queryClient = useQueryClient()
    useEffect(() => {
        if (!isPusherClientAvailable()) return
        const name = integrationChannel(getAiProvider(provider).integrationId)
        const channel = acquireChannel(name)
        const onUpdated = (payload: { provider?: string }) => {
            if (payload?.provider === provider) invalidateKeyRing(queryClient, provider)
        }
        const onResubscribe = () => void queryClient.invalidateQueries({ queryKey: aiApiKeysKey(provider) })
        channel.bind(AI_PROVIDER_KEYS_UPDATED_EVENT, onUpdated)
        channel.bind("pusher:subscription_succeeded", onResubscribe)
        return () => {
            channel.unbind(AI_PROVIDER_KEYS_UPDATED_EVENT, onUpdated)
            channel.unbind("pusher:subscription_succeeded", onResubscribe)
            releaseChannel(name)
        }
    }, [provider, queryClient])
}
