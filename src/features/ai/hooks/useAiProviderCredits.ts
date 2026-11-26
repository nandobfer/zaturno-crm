"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { AiProviderId } from "@/lib/ai/providers"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { aiKeys } from "./useAi"

export interface AiProviderCreditsDto {
    /** Saldo de créditos disponível (USD); `null` = não informado. */
    balance: number | null
    /** Total já usado pela conta (USD); `null` = não informado. */
    totalUsed: number | null
}

/**
 * Saldo de créditos da conta do provedor (Vercel AI Gateway). A chave fica sob a do consumo: cada uso
 * registrado (evento em tempo real do `useAiUsage`) também relê o saldo.
 */
export function useAiProviderCredits(provider: AiProviderId, enabled: boolean) {
    return useQuery({
        queryKey: [...aiKeys.usage(provider), "credits"],
        queryFn: async () => unwrapApi((await api.get<ApiResponse<AiProviderCreditsDto>>(`/ai/providers/${provider}/credits`)).data),
        enabled,
        retry: false,
    })
}
