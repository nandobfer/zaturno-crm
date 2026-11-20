"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { ClassChangeDto, ClientGarimpeiroDto } from "../types"

/** O Garimpeiro na ficha do cliente. Sob `["clients", slug]`: a classificação refaz estas consultas. */

const keys = {
    detail: (slug: string, id: string) => ["clients", slug, "garimpeiro", id] as const,
    history: (slug: string, id: string) => ["clients", slug, "garimpeiro", id, "history"] as const,
    explanation: (slug: string, id: string) => ["clients", slug, "garimpeiro", id, "explanation"] as const,
}

export function useClientGarimpeiro(clientId: string | null) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: keys.detail(slug, clientId ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ClientGarimpeiroDto>>(`/${slug}/clients/${clientId}/garimpeiro`)).data),
        enabled: Boolean(slug && clientId),
    })
}

export function useClassHistory(clientId: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: keys.history(slug, clientId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ClassChangeDto[]>>(`/${slug}/clients/${clientId}/garimpeiro/history`)).data),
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
                return unwrapApi((await api.get<ApiResponse<{ texto: string | null }>>(`/${slug}/clients/${clientId}/garimpeiro/explanation`)).data).texto
            } catch {
                return null
            }
        },
        enabled: Boolean(slug) && enabled,
        staleTime: 10 * 60_000,
        retry: false,
    })
}
