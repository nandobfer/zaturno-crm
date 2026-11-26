"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { ClassChangeDto, ClientClassificadorDto } from "../types"

/** O Classificador na ficha do cliente. Sob `["clients", slug]`: a classificação refaz estas consultas. */

const keys = {
    detail: (slug: string, id: string) => ["clients", slug, "classificador", id] as const,
    history: (slug: string, id: string) => ["clients", slug, "classificador", id, "history"] as const,
    explanation: (slug: string, id: string) => ["clients", slug, "classificador", id, "explanation"] as const,
}

export function useClientClassificador(clientId: string | null) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: keys.detail(slug, clientId ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ClientClassificadorDto>>(`/${slug}/clients/${clientId}/classificador`)).data),
        enabled: Boolean(slug && clientId),
    })
}

export function useClassHistory(clientId: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: keys.history(slug, clientId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ClassChangeDto[]>>(`/${slug}/clients/${clientId}/classificador/history`)).data),
        enabled: Boolean(slug) && enabled,
    })
}

/** Explicação da IA: falha ou indisponível vira `null` (o detalhe mostra só as notas, sem erro). */
export function useClassExplanation(clientId: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: keys.explanation(slug, clientId),
        queryFn: async () => {
            try {
                return unwrapApi((await api.get<ApiResponse<{ texto: string | null }>>(`/${slug}/clients/${clientId}/classificador/explanation`)).data).texto
            } catch {
                return null
            }
        },
        enabled: Boolean(slug) && enabled,
        staleTime: 10 * 60_000,
        retry: false,
    })
}
