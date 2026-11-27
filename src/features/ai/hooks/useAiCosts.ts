"use client"

import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { AI_USAGE_RECORDED_EVENT } from "@/lib/ai/usage-events"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { AI_BILLING_UPDATED_EVENT } from "@/features/ai-billing/schemas"
import { AI_PROVIDER_KEYS_UPDATED_EVENT } from "../api-keys"
import { AI_COSTS_QUERY_KEY, type AiCostsQuery, type AiCostSummaryDto } from "../costs"

/** Intervalo mínimo entre duas releituras disparadas pelo tempo real (rajada de chamadas do Agente Atendente). */
export const AI_COSTS_REALTIME_THROTTLE_MS = 5_000

/**
 * Painel "Custos por agente" (ZC-63). No canal privado da IA (`private-integration-ai`), cada uso registrado, plano
 * de cobrança alterado e PTAX/uso das assinaturas gravados relê o painel — no máximo uma vez a cada 5 s — e ao
 * (re)assinar o canal, repondo eventos perdidos numa reconexão.
 */
export function useAiCosts(query: AiCostsQuery | null) {
    const queryClient = useQueryClient()

    useEffect(() => {
        if (!isPusherClientAvailable()) return
        const name = integrationChannel("ai")
        const channel = acquireChannel(name)
        let last = 0
        let timer: ReturnType<typeof setTimeout> | null = null
        const invalidate = () => {
            last = Date.now()
            timer = null
            void queryClient.invalidateQueries({ queryKey: AI_COSTS_QUERY_KEY })
        }
        const refresh = () => {
            if (timer) return
            const wait = AI_COSTS_REALTIME_THROTTLE_MS - (Date.now() - last)
            if (wait <= 0) invalidate()
            else timer = setTimeout(invalidate, wait)
        }
        for (const event of [AI_USAGE_RECORDED_EVENT, AI_BILLING_UPDATED_EVENT, AI_PROVIDER_KEYS_UPDATED_EVENT, "pusher:subscription_succeeded"]) channel.bind(event, refresh)
        return () => {
            if (timer) clearTimeout(timer)
            for (const event of [AI_USAGE_RECORDED_EVENT, AI_BILLING_UPDATED_EVENT, AI_PROVIDER_KEYS_UPDATED_EVENT, "pusher:subscription_succeeded"]) channel.unbind(event, refresh)
            releaseChannel(name)
        }
    }, [queryClient])

    return useQuery({
        queryKey: [...AI_COSTS_QUERY_KEY, query],
        queryFn: async () => unwrapApi((await api.get<ApiResponse<AiCostSummaryDto>>("/ai/costs", { params: query })).data),
        enabled: query !== null,
        placeholderData: (previous) => previous,
        retry: false,
    })
}
