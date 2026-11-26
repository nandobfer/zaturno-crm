"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { WHATSAPP_NUMBER_EVENT } from "../../constants"
import type { WhatsAppChannel } from "../channel"
import type { WhatsAppNumberOptionDto } from "../types"

export const whatsAppNumberOptionKeys = {
    all: (slug: string) => ["whatsapp-numbers", slug] as const,
    list: (slug: string, todos: boolean, canal?: WhatsAppChannel) => ["whatsapp-numbers", slug, todos ? "todos" : "ativos", canal ?? "todos-canais"] as const,
}

/**
 * Números da empresa para escolher o número de envio (Nova conversa, campanha, configurações de envio) ou filtrar o
 * Atendimento (`todos`: inclui os desativados). Só o resumo, sem credenciais; refeito em tempo real quando um número
 * muda (ZC-37). ZC-47: números da Meta e instâncias de WhatsApp Web; `canal: "meta"` (campanhas) filtra.
 */
export function useWhatsAppNumberOptions(options: { todos?: boolean; enabled?: boolean; canal?: WhatsAppChannel } = {}) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const todos = options.todos === true
    useCompanyRealtime({ [WHATSAPP_NUMBER_EVENT]: () => void queryClient.invalidateQueries({ queryKey: whatsAppNumberOptionKeys.all(slug) }) })
    return useQuery({
        queryKey: whatsAppNumberOptionKeys.list(slug, todos, options.canal),
        queryFn: async () =>
            unwrapApi((await api.get<ApiResponse<{ numbers: WhatsAppNumberOptionDto[] }>>(`/${slug}/whatsapp-numbers`, { params: { ...(todos ? { todos: "true" } : {}), ...(options.canal ? { canal: options.canal } : {}) } })).data).numbers,
        enabled: Boolean(slug) && options.enabled !== false,
        staleTime: 30_000,
    })
}
