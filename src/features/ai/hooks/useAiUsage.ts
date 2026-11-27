"use client"

import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { getAiProvider, type AiProviderId } from "@/lib/ai/providers"
import { AI_USAGE_RECORDED_EVENT, type AiUsageRecordedPayload } from "@/lib/ai/usage-events"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { AI_BILLING_UPDATED_EVENT } from "@/features/ai-billing/schemas"
import { AI_PROVIDER_KEYS_UPDATED_EVENT } from "../api-keys"
import type { AiUsageQuery, AiUsageSummary } from "../usage"
import { aiKeys } from "./useAi"

/**
 * Consumo do provedor no período. Com o Pusher configurado, cada novo uso registrado recarrega o
 * resumo (inclusive ao reassinar o canal, repondo eventos perdidos numa reconexão).
 */
export function useAiUsage(provider: AiProviderId, query: AiUsageQuery | null) {
    const queryClient = useQueryClient()

    useEffect(() => {
        if (!isPusherClientAvailable()) return
        const name = integrationChannel(getAiProvider(provider).integrationId)
        const channel = acquireChannel(name)
        const refresh = () => void queryClient.invalidateQueries({ queryKey: aiKeys.usage(provider) })
        const onRecorded = (payload: AiUsageRecordedPayload) => {
            if (payload?.provider === provider) refresh()
        }
        channel.bind(AI_USAGE_RECORDED_EVENT, onRecorded)
        // Plano de cobrança alterado (custo efetivo recalculado) e PTAX/uso das assinaturas gravados (ZC-63).
        channel.bind(AI_PROVIDER_KEYS_UPDATED_EVENT, onRecorded)
        channel.bind("pusher:subscription_succeeded", refresh)
        const aiName = integrationChannel("ai")
        const aiChannel = acquireChannel(aiName)
        aiChannel.bind(AI_BILLING_UPDATED_EVENT, refresh)
        return () => {
            channel.unbind(AI_USAGE_RECORDED_EVENT, onRecorded)
            channel.unbind(AI_PROVIDER_KEYS_UPDATED_EVENT, onRecorded)
            channel.unbind("pusher:subscription_succeeded", refresh)
            aiChannel.unbind(AI_BILLING_UPDATED_EVENT, refresh)
            releaseChannel(name)
            releaseChannel(aiName)
        }
    }, [provider, queryClient])

    return useQuery({
        queryKey: [...aiKeys.usage(provider), query],
        queryFn: async () => unwrapApi((await api.get<ApiResponse<AiUsageSummary>>(`/ai/providers/${provider}/usage`, { params: query })).data),
        enabled: query !== null,
        placeholderData: (previous) => previous,
        retry: false,
    })
}
