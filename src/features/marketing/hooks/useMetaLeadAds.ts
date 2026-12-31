"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { companyMarketingChannel } from "@/lib/pusher/channel-names"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { LEAD_ADS_UPDATED_EVENT, type ReceiptState } from "../meta-lead-ads/constants"
import type { MetaFormConfigInput, MetaFormSimulateInput } from "../meta-lead-ads/schemas"
import type { AuthorizedPageDto, LeadAdsOverviewDto, MetaFormDetailDto, MetaFormListItemDto, MetaReceiptListDto, MetaSimulationDto } from "../meta-lead-ads/types"
import { marketingKeys } from "./useMarketing"

/** Formulários da Meta (ZC-96). As chaves ficam sob `marketingKeys.all`: o tempo real do módulo já as refaz. */
export interface ReceiptFilters {
    page: number
    estado: ReceiptState | ""
    pendentes: boolean
}

export const metaLeadAdsKeys = {
    all: (slug: string) => [...marketingKeys.all(slug), "meta-lead-ads"] as const,
    overview: (slug: string) => [...marketingKeys.all(slug), "meta-lead-ads", "overview"] as const,
    forms: (slug: string) => [...marketingKeys.all(slug), "meta-lead-ads", "forms"] as const,
    form: (slug: string, id: string) => [...marketingKeys.all(slug), "meta-lead-ads", "forms", id] as const,
    receipts: (slug: string, filters: ReceiptFilters) => [...marketingKeys.all(slug), "meta-lead-ads", "receipts", filters] as const,
}

const base = (slug: string) => `/${slug}/marketing/meta-lead-ads`

function useLeadAdsQuery<T>(key: (slug: string) => readonly unknown[], path: string, params?: Record<string, unknown>, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: key(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<T>>(`${base(slug)}${path}`, { params })).data),
        enabled: Boolean(slug) && enabled,
        placeholderData: params ? keepPreviousData : undefined,
    })
}

export const useLeadAdsOverview = (enabled = true) => useLeadAdsQuery<LeadAdsOverviewDto>(metaLeadAdsKeys.overview, "", undefined, enabled)
export const useMetaForms = () => useLeadAdsQuery<MetaFormListItemDto[]>(metaLeadAdsKeys.forms, "/forms")
export const useMetaForm = (id: string) => useLeadAdsQuery<MetaFormDetailDto>((slug) => metaLeadAdsKeys.form(slug, id), `/forms/${id}`)
export const useMetaReceipts = (filters: ReceiptFilters) =>
    useLeadAdsQuery<MetaReceiptListDto>((slug) => metaLeadAdsKeys.receipts(slug, filters), "/receipts", { page: filters.page, estado: filters.estado || undefined, pendentes: filters.pendentes || undefined })

function useLeadAdsMutation<TInput, TResult>(request: (path: string, input: TInput) => Promise<{ data: ApiResponse<TResult> }>, refresh = true) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: TInput) => unwrapApi((await request(base(slug), input)).data),
        // Também na falha: a Meta pode ter recusado o acesso e mudado o estado da página.
        onSettled: () => (refresh ? queryClient.invalidateQueries({ queryKey: metaLeadAdsKeys.all(slug) }) : undefined),
    })
}

export const useStartAuthorization = () => useLeadAdsMutation<void, { sessaoId: string }>((path) => api.post(`${path}/authorization`), false)
export const useCompleteAuthorization = () => useLeadAdsMutation<{ sessaoId: string; code: string }, AuthorizedPageDto[]>((path, input) => api.put(`${path}/authorization`, input), false)
export const useConnectPage = () => useLeadAdsMutation<{ sessaoId: string; pageId: string }, { id: string }>((path, input) => api.post(`${path}/pages`, input))
export const useVerifyPage = () => useLeadAdsMutation<string, { id: string }>((path, id) => api.post(`${path}/pages/${id}/verify`))
export const useSyncPage = () => useLeadAdsMutation<string, { id: string }>((path, id) => api.post(`${path}/pages/${id}/sync`))
export const useDisconnectPage = () => useLeadAdsMutation<string, { id: string }>((path, id) => api.delete(`${path}/pages/${id}`))
export const useConfigureForm = () =>
    useLeadAdsMutation<{ id: string; versao: number; configuracao: MetaFormConfigInput }, MetaFormDetailDto>((path, { id, ...input }) => api.put(`${path}/forms/${id}`, input))
export const useSetFormActive = () => useLeadAdsMutation<{ id: string; versao: number; ativo: boolean }, MetaFormDetailDto>((path, { id, ...input }) => api.put(`${path}/forms/${id}/active`, input))
export const useSimulateForm = () => useLeadAdsMutation<MetaFormSimulateInput & { id: string }, MetaSimulationDto>((path, { id, ...input }) => api.post(`${path}/forms/${id}/simulate`, input), false)
export const useRetryReceipt = () => useLeadAdsMutation<string, { id: string }>((path, id) => api.post(`${path}/receipts/${id}/retry`))

/** Os canais dos recebimentos vêm do servidor, pela mesma regra da consulta. */
export function useMetaLeadAdsRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const { data: me } = useCurrentUser()
    const { data: overview } = useLeadAdsOverview()
    const companyId = me?.empresas.find((item) => item.slug === slug)?.id
    const refresh = () => void queryClient.invalidateQueries({ queryKey: metaLeadAdsKeys.all(slug) })
    useCompanyRealtime({ [LEAD_ADS_UPDATED_EVENT]: refresh }, companyId ? [companyMarketingChannel(companyId), ...(overview?.canaisRecebimentos ?? [])] : [])
}

/** Funil e ficha: a origem que um formulário trouxe só é avisada nos canais dos recebimentos que a pessoa alcança. */
export function useReceiptOriginRealtime(onChange: () => void) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const canView = usePermissions().can("marketing.view")
    const { data: overview } = useLeadAdsOverview(canView)
    const refresh = () => {
        void queryClient.invalidateQueries({ queryKey: marketingKeys.all(slug) })
        onChange()
    }
    useCompanyRealtime({ [LEAD_ADS_UPDATED_EVENT]: refresh }, canView ? (overview?.canaisRecebimentos ?? []) : [])
}
