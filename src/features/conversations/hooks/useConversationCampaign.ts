"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { ConversationCampaignDto } from "../types"
import { conversationKeys } from "./useConversations"

/** Campanha de onde a conversa veio (regras para consultar no atendimento); sob o detalhe da conversa. */
export function useConversationCampaign(conversationId: string) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: [...conversationKeys.detail(slug, conversationId), "campaign"],
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ConversationCampaignDto | null>>(`/${slug}/conversations/${conversationId}/campaign`)).data),
        enabled: Boolean(slug && conversationId),
        staleTime: 60_000,
    })
}
