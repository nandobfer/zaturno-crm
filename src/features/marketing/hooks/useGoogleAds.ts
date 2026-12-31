"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse, PaginatedResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { DeliveryStatus } from "../conversions/constants"
import type { AccountsSelectData, ActionLocateData, DeliveryValidateData, MappingActivateData, MappingCreateInput, MappingPauseData, MappingUpdateData } from "../google-ads/schemas"
import type { GoogleActionLocatedDto, GoogleAdsDto, GoogleDeliveryDto, GoogleDeliveryListItemDto } from "../google-ads/types"
import { marketingKeys } from "./useMarketing"

/** Google Ads (ZC-98), sob `marketingKeys.all`: o tempo real do módulo já refaz as consultas. */
export const googleAdsKeys = {
    overview: (slug: string) => [...marketingKeys.all(slug), "google-ads"] as const,
    deliveries: (slug: string, page: number, situacao: DeliveryStatus | null) => [...marketingKeys.all(slug), "google-ads", "deliveries", page, situacao] as const,
}

export const DELIVERY_PAGE_SIZE = 10
const path = (slug: string) => `/${slug}/marketing/google-ads`

export function useGoogleAds() {
    const slug = useCompanySlug()
    return useQuery({ queryKey: googleAdsKeys.overview(slug), queryFn: async () => unwrapApi((await api.get<ApiResponse<GoogleAdsDto>>(path(slug))).data), enabled: Boolean(slug) })
}

export function useGoogleDeliveries(page: number, situacao: DeliveryStatus | null) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: googleAdsKeys.deliveries(slug, page, situacao),
        queryFn: async () => (await api.get<PaginatedResponse<GoogleDeliveryListItemDto>>(`${path(slug)}/deliveries`, { params: { page, limit: DELIVERY_PAGE_SIZE, ...(situacao ? { situacao } : {}) } })).data,
        placeholderData: keepPreviousData,
        enabled: Boolean(slug),
    })
}

/** Conexões e vínculos: a resposta já é a tela inteira atualizada. */
function useGoogleAdsMutation<TInput>(request: (slug: string, input: TInput) => Promise<{ data: ApiResponse<GoogleAdsDto> }>) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: TInput) => unwrapApi((await request(slug, input)).data),
        onSuccess: (data) => {
            queryClient.setQueryData(googleAdsKeys.overview(slug), data)
            return queryClient.invalidateQueries({ queryKey: [...googleAdsKeys.overview(slug), "deliveries"] })
        },
    })
}

/** Leva ao Google; o retorno abre de novo a subaba. */
export function useAuthorizeGoogle() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async (conexaoId: string | null) => unwrapApi((await api.post<ApiResponse<{ url: string }>>(`${path(slug)}/connections/authorize`, { conexaoId })).data),
        onSuccess: ({ url }) => window.location.assign(url),
    })
}

export function useDisconnectGoogle() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => unwrapApi((await api.delete<ApiResponse<{ concessaoMantida: boolean }>>(`${path(slug)}/connections/${id}`)).data),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: googleAdsKeys.overview(slug) }),
    })
}

/** Localiza uma ação pelo ID do Google e devolve o id interno dela, já com a tela atualizada. */
export function useLocateGoogleAction() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ connectionId, ...input }: ActionLocateData & { connectionId: string }) => unwrapApi((await api.post<ApiResponse<GoogleActionLocatedDto>>(`${path(slug)}/connections/${connectionId}/actions`, input)).data),
        onSuccess: ({ situacao }) => queryClient.setQueryData(googleAdsKeys.overview(slug), situacao),
    })
}

export const useRefreshGoogleAccounts = () => useGoogleAdsMutation((slug, id: string) => api.post(`${path(slug)}/connections/${id}/accounts`))
export const useSelectGoogleAccounts = () => useGoogleAdsMutation((slug, { id, ...input }: AccountsSelectData & { id: string }) => api.put(`${path(slug)}/connections/${id}/accounts`, input))
export const useCreateMapping = () => useGoogleAdsMutation((slug, input: MappingCreateInput) => api.post(`${path(slug)}/mappings`, input))
export const useUpdateMapping = () => useGoogleAdsMutation((slug, { id, ...input }: MappingUpdateData & { id: string }) => api.patch(`${path(slug)}/mappings/${id}`, input))
export const useActivateMapping = () => useGoogleAdsMutation((slug, { id, ...input }: MappingActivateData & { id: string }) => api.post(`${path(slug)}/mappings/${id}/activate`, input))
export const usePauseMapping = () => useGoogleAdsMutation((slug, { id, ...input }: MappingPauseData & { id: string }) => api.post(`${path(slug)}/mappings/${id}/pause`, input))

/** Comandos de um envio: valem na subaba e na ficha, então refazem o módulo inteiro. */
function useDeliveryMutation<TInput>(request: (slug: string, input: TInput) => Promise<{ data: ApiResponse<GoogleDeliveryDto> }>) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({ mutationFn: async (input: TInput) => unwrapApi((await request(slug, input)).data), onSuccess: () => queryClient.invalidateQueries({ queryKey: marketingKeys.all(slug) }) })
}

export const useValidateDelivery = () => useDeliveryMutation((slug, { id, ...input }: DeliveryValidateData & { id: string }) => api.post(`${path(slug)}/deliveries/${id}/validate`, input))
export const useRetryDelivery = () => useDeliveryMutation((slug, { id, confirmarIncerto,tentativa }: { id: string; confirmarIncerto: boolean;tentativa?:string }) => api.post(`${path(slug)}/deliveries/${id}/retry`, { confirmarIncerto,tentativa }))
