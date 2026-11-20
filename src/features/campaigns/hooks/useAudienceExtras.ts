"use client"

import { useEffect, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { ReadyAudienceDto } from "@/features/audience-presets/types"
import type { CampaignProductsInput, SegmentInput } from "../schemas"
import type { AudienceClientsDto } from "../types"
import { campaignKeys } from "./useCampaigns"

const DEBOUNCE_MS = 400

/** Valor depois de `ms` sem mudar (texto serializado: mudanças de referência não refazem a consulta). */
function useDebounced(value: string, ms = DEBOUNCE_MS): string {
    const [debounced, setDebounced] = useState(value)
    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), ms)
        return () => clearTimeout(timer)
    }, [value, ms])
    return debounced
}

/** Categorias do cadastro de produtos (regras de compra por categoria, #197). */
export function useProductCategories(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: campaignKeys.productCategories(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<string[]>>(`/${slug}/campaigns/product-categories`)).data),
        enabled: Boolean(slug) && enabled,
        staleTime: 5 * 60_000,
    })
}

/**
 * Públicos prontos da etapa Segmento (#197) com a contagem de hoje nas filiais e na lista da campanha.
 * Os filtros do segmento não entram: trocar filtro não recalcula os cartões.
 */
export function useReadyAudiences(segment: Pick<SegmentInput, "filiais" | "lista"> | undefined, products: CampaignProductsInput | null, enabled = true) {
    const slug = useCompanySlug()
    const serialized = useDebounced(JSON.stringify(segment ? { filiais: segment.filiais, lista: segment.lista ?? null, campanha: products } : null))
    const body = JSON.parse(serialized) as unknown
    return useQuery({
        queryKey: campaignKeys.readyAudiences(slug, serialized),
        queryFn: async () => unwrapApi((await api.post<ApiResponse<ReadyAudienceDto[]>>(`/${slug}/campaigns/ready-audiences`, body)).data),
        enabled: Boolean(slug) && enabled && body !== null,
        placeholderData: keepPreviousData,
        staleTime: 60_000,
    })
}

/**
 * Lista "Clientes do público" (#197): uma consulta só por segmento — busca e rolagem são na tela. Os tirados
 * à mão não vão no pedido (a tela risca pelo formulário): desmarcar um cliente não refaz a lista. Reabrir a
 * gaveta com o mesmo segmento usa o que já veio (1 min).
 */
export function useAudienceClients(segment: SegmentInput | undefined, products: CampaignProductsInput | null, enabled = true) {
    const slug = useCompanySlug()
    const serialized = JSON.stringify(segment ? { ...segment, excluidos: undefined, campanha: products } : null)
    const body = JSON.parse(serialized) as Record<string, unknown> | null
    return useQuery({
        queryKey: campaignKeys.audienceClients(slug, serialized),
        queryFn: async () => unwrapApi((await api.post<ApiResponse<AudienceClientsDto>>(`/${slug}/campaigns/audience-clients`, body)).data),
        enabled: Boolean(slug) && enabled && body !== null,
        staleTime: 60_000,
    })
}
