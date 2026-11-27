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
import { AI_PROVIDER_KEYS_UPDATED_EVENT, type AiApiKeyProviderId, type AiApiKeyRingDto, type AiApiKeySelectionInput, type CreateAiApiKeyInput, type UpdateAiApiKeyInput } from "../api-keys"
import type { AiKeyBilling } from "@/features/ai-billing/schemas"
import { AI_COSTS_QUERY_KEY } from "../costs"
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

/** O que depende das chaves em uso: o chaveiro, a situação dos provedores e a lista de modelos. */
function invalidateKeyRing(queryClient: QueryClient, provider: AiApiKeyProviderId) {
    void queryClient.invalidateQueries({ queryKey: aiApiKeysKey(provider) })
    void queryClient.invalidateQueries({ queryKey: aiKeys.providers })
    void queryClient.invalidateQueries({ queryKey: aiKeys.models(provider) })
}

/**
 * Mutações do chaveiro. O estado final vem SEMPRE do servidor: quando a última mutação em voo termina,
 * o chaveiro é relido uma única vez. Pôr ou tirar uma chave de uso é otimista (a marca "Em uso" muda na
 * hora); se falhar, o toast avisa e a releitura devolve o estado real, sem restaurar uma cópia antiga.
 * Pôr e tirar de uso compartilham o `scope` do provedor: cliques opostos rodam em série.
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
        onSuccess: (_data, { input }) => toast.success(input.secret !== undefined ? "Segredo da chave substituído" : "Chave renomeada"),
        onError: onError("Não foi possível atualizar a chave"),
        onSettled: settle,
    })
    const toggle = useMutation({
        mutationKey: key,
        scope: { id: `ai-api-keys-selection-${provider}` },
        mutationFn: async ({ id, selected }: { id: string } & AiApiKeySelectionInput) => unwrapApi((await api.patch<ApiResponse<AiApiKeyRingDto>>(`${base(provider)}/${id}/selection`, { selected })).data),
        onMutate: async ({ id, selected }) => {
            await queryClient.cancelQueries({ queryKey: aiApiKeysKey(provider) })
            queryClient.setQueryData<AiApiKeyRingDto>(aiApiKeysKey(provider), (current) => (current ? { ...current, keys: current.keys.map((item) => (item.id === id ? { ...item, active: selected } : item)) } : current))
        },
        onSuccess: (_data, { selected }) => toast.success(selected ? "Chave posta em uso" : "Chave tirada de uso"),
        onError: onError("Não foi possível alterar a chave em uso"),
        onSettled: settle,
    })
    const remove = useMutation({
        mutationKey: key,
        mutationFn: async (id: string) => unwrapApi((await api.delete<ApiResponse<AiApiKeyRingDto>>(`${base(provider)}/${id}`)).data),
        onSuccess: () => toast.success("Chave removida"),
        onError: onError("Não foi possível remover a chave"),
        onSettled: settle,
    })
    // Plano de cobrança (ZC-63): o custo efetivo é recalculado no servidor; consumo e painel de custos se releem.
    const billing = useMutation({
        mutationKey: key,
        mutationFn: async ({ id, billing }: { id: string; billing: AiKeyBilling }) => unwrapApi((await api.patch<ApiResponse<AiApiKeyRingDto>>(`${base(provider)}/${id}/billing`, billing)).data),
        onSuccess: () => {
            toast.success("Plano de cobrança salvo")
            void queryClient.invalidateQueries({ queryKey: aiKeys.usage(provider) })
            void queryClient.invalidateQueries({ queryKey: AI_COSTS_QUERY_KEY })
        },
        onError: onError("Não foi possível salvar o plano de cobrança"),
        onSettled: settle,
    })
    return { create, update, toggle, remove, billing }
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
