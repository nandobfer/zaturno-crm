"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { MetaWebhookStatusDto } from "@/features/whatsapp/meta/webhook-status-dto"

export const metaWebhookStatusKey = ["integrations", "meta", "webhook"] as const

/** Endereço do webhook da Meta e a situação do último evento (relido a cada 30 s com a tela aberta). */
export function useMetaWebhookStatus(enabled = true) {
    return useQuery({
        queryKey: metaWebhookStatusKey,
        enabled,
        refetchInterval: 30_000,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MetaWebhookStatusDto>>("/integrations/meta/webhook")).data),
    })
}
