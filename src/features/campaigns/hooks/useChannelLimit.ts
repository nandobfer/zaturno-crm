"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { WHATSAPP_NUMBER_EVENT } from "@/features/whatsapp/constants"
import type { ChannelLimitDto } from "../types"

export const channelLimitKeys = {
    all: (slug: string) => ["campaigns", slug, "channel-limit"] as const,
    number: (slug: string, numberId: string | null) => ["campaigns", slug, "channel-limit", numberId ?? "unico"] as const,
}

/**
 * Limite de 24 h do número de envio da campanha (ZC-37), lido na Meta a cada tela que precisa dele (sem cache entre
 * telas). Sem número escolhido, nada é consultado. Erro = sem limite: o plano não aparece e a submissão fica travada.
 * Um número alterado (`whatsapp-number-updated`) refaz a leitura.
 */
export function useChannelLimit(numberId: string | null, enabled = true) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({ [WHATSAPP_NUMBER_EVENT]: () => void queryClient.invalidateQueries({ queryKey: channelLimitKeys.all(slug) }) })
    return useQuery({
        queryKey: channelLimitKeys.number(slug, numberId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ChannelLimitDto>>(`/${slug}/campaigns/channel-limit`, { params: { numero: numberId } })).data),
        enabled: Boolean(slug) && Boolean(numberId) && enabled,
        retry: false,
        staleTime: 0,
        refetchOnMount: "always",
    })
}
