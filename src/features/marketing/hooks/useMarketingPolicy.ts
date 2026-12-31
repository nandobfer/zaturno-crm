"use client"

import { useEffect } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { MARKETING_UPDATED_EVENT, type RetentionTerms } from "../constants"
import type { PolicyUpdateInput } from "../schemas"
import type { MarketingPolicyDto, MarketingPolicyImpactDto } from "../types"

const POLICY_KEY = ["integrations", "marketing", "policy"] as const
const POLICY_PATH = "/integrations/marketing/policy"

/** Prazos globais de Marketing (Integrações › Marketing), relidos quando outra pessoa altera. */
export function useMarketingPolicy() {
    const queryClient = useQueryClient()
    useEffect(() => {
        if (!isPusherClientAvailable()) return
        const name = integrationChannel("marketing")
        const channel = acquireChannel(name)
        const refresh = () => void queryClient.invalidateQueries({ queryKey: POLICY_KEY })
        const events = [MARKETING_UPDATED_EVENT, "pusher:subscription_succeeded"]
        for (const event of events) channel.bind(event, refresh)
        return () => {
            for (const event of events) channel.unbind(event, refresh)
            releaseChannel(name)
        }
    }, [queryClient])
    return useQuery({ queryKey: POLICY_KEY, queryFn: async () => unwrapApi((await api.get<ApiResponse<MarketingPolicyDto>>(POLICY_PATH)).data), retry: false })
}

/** O que muda nos registros existentes, com a confirmação ligada a esta alteração. */
export function usePreviewMarketingPolicy() {
    return useMutation({
        mutationFn: async (input: { versao: number; prazos: RetentionTerms }) => unwrapApi((await api.post<ApiResponse<MarketingPolicyImpactDto>>(`${POLICY_PATH}/impact`, input)).data),
    })
}

export function useSaveMarketingPolicy() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: PolicyUpdateInput) => unwrapApi((await api.put<ApiResponse<MarketingPolicyDto>>(POLICY_PATH, input)).data),
        onSuccess: (saved) => queryClient.setQueryData(POLICY_KEY, saved),
        // Conflito de versão: traz os prazos atuais para a pessoa conferir.
        onError: () => queryClient.invalidateQueries({ queryKey: POLICY_KEY }),
    })
}
