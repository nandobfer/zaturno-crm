"use client"

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { customFieldKeys } from "@/features/custom-fields/hooks/useCustomFields"
import { productKeys } from "@/features/products/hooks/useProducts"
import { stockKeys } from "@/features/stock/hooks/useStock"
import type { DataEntity } from "@/features/data-sources/constants"
import type { ApiTokenDto, DataSourceSettingsDto, SourceChoice } from "@/features/data-sources/types"
import type { ApiTokenInput } from "@/features/data-sources/schemas"

export const dataSourcesKeys = { all: (slug: string) => ["settings", slug, "data-sources"] as const }

export function useDataSources() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: dataSourcesKeys.all(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<DataSourceSettingsDto>>(`/${slug}/settings/data-sources`)).data),
        enabled: Boolean(slug),
        retry: false,
    })
}

/** Tempo real: outra pessoa trocou a fonte ou chegaram dados → refaz a aba. */
export function useDataSourcesRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: dataSourcesKeys.all(slug) })
    useCompanyRealtime({ "data-sources-updated": refresh, "clients-synced": refresh, "purchase-history-updated": refresh })
}

/**
 * Mudança feita na Administração (tokens do sistema): lá não se assina o canal da empresa e o
 * `data-sources-updated` não chega, então voltar à empresa mostraria Fontes de dados, Ficha do cliente e clientes do
 * cache. Desatualiza o que o evento desatualizaria, de todas as empresas (aqui não há slug): nada é buscado agora, só
 * ao abrir a tela de novo.
 */
export function invalidateCompanySourceCaches(queryClient: QueryClient) {
    void queryClient.invalidateQueries({ queryKey: ["settings"] })
    void queryClient.invalidateQueries({ queryKey: ["clients"] })
}

export function useChangeEntitySource() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ entidade, fonte }: { entidade: DataEntity; fonte: SourceChoice }) =>
            unwrapApi((await api.put<ApiResponse<DataSourceSettingsDto>>(`/${slug}/settings/data-sources/${entidade}`, { fonte })).data),
        onSuccess: (settings) => {
            queryClient.setQueryData(dataSourcesKeys.all(slug), settings)
            // A lista e a ficha de clientes mudam (travas, filtro de compras, cartões), e a aba "Ficha do
            // cliente" também (painéis e "Dados do {fonte}" vêm da fonte dona).
            void queryClient.invalidateQueries({ queryKey: ["clients", slug] })
            void queryClient.invalidateQueries({ queryKey: customFieldKeys.settings(slug) })
            // Estoque (menu, telas e colunas), produtos e campanhas (filtros de compra, público e Cobertura)
            // dependem da fonte: na hora para quem trocou, mesmo sem o tempo real (issue #153).
            void queryClient.invalidateQueries({ queryKey: stockKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: productKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: ["campaigns", slug] })
            toast.success("Fonte dos dados atualizada.")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível trocar a fonte.")),
    })
}

export const apiTokensKeys = { all: (slug: string) => ["settings", slug, "data-sources", "tokens"] as const }

export function useApiTokens() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: apiTokensKeys.all(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ApiTokenDto[]>>(`/${slug}/settings/data-sources/tokens`)).data),
        enabled: Boolean(slug),
        retry: false,
    })
}

/** Gera o token; o valor só existe na resposta (a tela mostra uma vez). */
export function useCreateApiToken() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: ApiTokenInput) =>
            unwrapApi((await api.post<ApiResponse<{ token: string; item: ApiTokenDto }>>(`/${slug}/settings/data-sources/tokens`, input)).data),
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: apiTokensKeys.all(slug) }),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível gerar o token.")),
    })
}

/** Revogação com resposta otimista (a linha some) e reversão se falhar. */
export function useRevokeApiToken() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = apiTokensKeys.all(slug)
    return useMutation({
        mutationFn: async (tokenId: string) => unwrapApi((await api.delete<ApiResponse<{ revogado: boolean }>>(`/${slug}/settings/data-sources/tokens/${tokenId}`)).data),
        onMutate: async (tokenId) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<ApiTokenDto[]>(key)
            if (previous) queryClient.setQueryData<ApiTokenDto[]>(key, previous.filter((token) => token.id !== tokenId))
            return { previous }
        },
        onError: (error, _id, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível revogar o token."))
        },
        onSuccess: () => toast.success("Token revogado. Quem usava este token não envia mais dados."),
    })
}
