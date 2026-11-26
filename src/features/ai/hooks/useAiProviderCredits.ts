"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { AiProviderId } from "@/lib/ai/providers"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { aiKeys } from "./useAi"

export interface AiProviderCreditsDto {
    /** Soma dos saldos de créditos (USD) das chaves que responderam; `null` = não informado. */
    balance: number | null
    /** Soma do total já usado (USD) das chaves que responderam; `null` = não informado. */
    totalUsed: number | null
    /** Chaves consultadas, quantas responderam e as que falharam (soma parcial). */
    keys: { total: number; ok: number; failures: { name: string; message: string }[] }
}

/**
 * Saldo de créditos do provedor (Vercel AI Gateway), somado entre todas as chaves cadastradas. A chave fica sob a do consumo: cada uso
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
