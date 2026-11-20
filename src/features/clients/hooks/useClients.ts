"use client"

import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { ClientHistoryEntryDto, ClientListResponse, ClientProfileDto } from "../types"

/** Consultas de clientes da empresa da rota (lista por cursor e ficha). */

export interface ClientListFilters {
    busca: string
    filial: string[]
    vendedor: string[]
    /** Situação de compra (só em empresa com ERP sincronizado). */
    compras?: string[]
    /** Perfil de compra (tags). */
    perfil?: string[]
    /** Filtros por campo personalizado (codificados, `encodeFieldFilter`). */
    campos?: string[]
    /** Agente Garimpeiro (só com ele ligado): classe e situação de recompra. */
    classe?: string[]
    recompra?: string[]
    /** Importância do cliente (issue #87). */
    importancia?: string[]
    /** Período da última compra (GO-DEV-873), `AAAA-MM-DD`. */
    compraDe?: string
    compraAte?: string
}

export const clientKeys = {
    all: (slug: string) => ["clients", slug] as const,
    list: (slug: string, filters: ClientListFilters) => ["clients", slug, "list", filters] as const,
    detail: (slug: string, id: string) => ["clients", slug, "detail", id] as const,
    history: (slug: string, id: string) => ["clients", slug, "history", id] as const,
    proposals: (slug: string, id: string) => ["clients", slug, "proposals", id] as const,
}

export function unwrapApi<T>(response: ApiResponse<T>): T {
    if (!response.success || response.data === undefined) throw new Error(response.error ?? "Resposta inválida")
    return response.data
}

export function useClients(filters: ClientListFilters, enabled = true) {
    const slug = useCompanySlug()
    return useInfiniteQuery({
        queryKey: clientKeys.list(slug, filters),
        initialPageParam: undefined as string | undefined,
        queryFn: async ({ pageParam }) =>
            unwrapApi(
                (
                    await api.get<ApiResponse<ClientListResponse>>(`/${slug}/clients`, {
                        params: {
                            busca: filters.busca || undefined,
                            filial: filters.filial.length ? filters.filial.join(",") : undefined,
                            vendedor: filters.vendedor.length ? filters.vendedor.join(",") : undefined,
                            compras: filters.compras?.length ? filters.compras.join(",") : undefined,
                            perfil: filters.perfil?.length ? filters.perfil.join(",") : undefined,
                            campos: filters.campos?.length ? filters.campos.join(",") : undefined,
                            classe: filters.classe?.length ? filters.classe.join(",") : undefined,
                            recompra: filters.recompra?.length ? filters.recompra.join(",") : undefined,
                            importancia: filters.importancia?.length ? filters.importancia.join(",") : undefined,
                            compraDe: filters.compraDe || undefined,
                            compraAte: filters.compraAte || undefined,
                            cursor: pageParam,
                            limit: 50,
                        },
                    })
                ).data,
            ),
        getNextPageParam: (last) => last.nextCursor ?? undefined,
        placeholderData: keepPreviousData,
        enabled: enabled && Boolean(slug),
    })
}

export function useClient(id: string | null | undefined) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: clientKeys.detail(slug, id ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ClientProfileDto>>(`/${slug}/clients/${id}`)).data),
        enabled: Boolean(slug && id),
        // 404 = não existe ou fora do escopo: mostrar "não encontrado" na hora, sem novas tentativas.
        retry: (failureCount, error) => (error as { response?: { status?: number } } | null)?.response?.status !== 404 && failureCount < 3,
    })
}

/** "Histórico de alterações" do cliente (só com o diálogo aberto). */
export function useClientHistory(id: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: clientKeys.history(slug, id),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ClientHistoryEntryDto[]>>(`/${slug}/clients/${id}/history`)).data),
        enabled: Boolean(slug && id) && enabled,
    })
}
