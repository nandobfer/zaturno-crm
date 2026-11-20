"use client"

import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { ClientBolsaoResponse } from "../types"
import type { ClientBolsaoMotivo } from "../utils/client-bolsao"
import { unwrapApi } from "./useClients"

/**
 * Bolsão de clientes (issue #50): base das abas Bolsão da Minha carteira e da tela Carteiras.
 * Fica sob `["clients", slug]`: o `client-bolsao-changed` (useClientsRealtime) refaz a lista na hora.
 */

export interface ClientBolsaoFilters {
    busca: string
    cidade: string[]
    motivo: ClientBolsaoMotivo[]
    filial: string[]
    /** "Com conversa esperando". */
    esperando: boolean
}

export const DEFAULT_CLIENT_BOLSAO_FILTERS: ClientBolsaoFilters = { busca: "", cidade: [], motivo: [], filial: [], esperando: false }

export const clientBolsaoKey = (slug: string, filters: ClientBolsaoFilters) => ["clients", slug, "bolsao", filters] as const

const PAGE = 50

export function useClientBolsao(filters: ClientBolsaoFilters, enabled = true) {
    const slug = useCompanySlug()
    return useInfiniteQuery({
        queryKey: clientBolsaoKey(slug, filters),
        initialPageParam: 0,
        queryFn: async ({ pageParam }) =>
            unwrapApi(
                (
                    await api.get<ApiResponse<ClientBolsaoResponse>>(`/${slug}/clients/bolsao`, {
                        params: {
                            busca: filters.busca || undefined,
                            cidade: filters.cidade.length ? filters.cidade.join(",") : undefined,
                            motivo: filters.motivo.length ? filters.motivo.join(",") : undefined,
                            filial: filters.filial.length ? filters.filial.join(",") : undefined,
                            esperando: filters.esperando ? "1" : undefined,
                            offset: pageParam,
                            limit: PAGE,
                        },
                    })
                ).data,
            ),
        getNextPageParam: (last) => last.nextOffset ?? undefined,
        placeholderData: keepPreviousData,
        enabled: enabled && Boolean(slug),
    })
}
