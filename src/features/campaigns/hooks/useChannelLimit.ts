"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { ChannelLimitDto } from "../types"

export const channelLimitKey = (slug: string) => ["campaigns", slug, "channel-limit"] as const

/**
 * Limite de 24 h do número de envio, lido na Meta a cada tela que precisa dele (sem cache entre
 * telas). Erro = sem limite: o plano não aparece e a submissão fica travada.
 */
export function useChannelLimit(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: channelLimitKey(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ChannelLimitDto>>(`/${slug}/campaigns/channel-limit`)).data),
        enabled: Boolean(slug) && enabled,
        retry: false,
        staleTime: 0,
        refetchOnMount: "always",
    })
}
