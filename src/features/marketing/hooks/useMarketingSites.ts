"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse, PaginatedResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { FUNNEL_COLUMNS_EVENT } from "@/features/funnel/constants"
import type { CredentialOperation } from "../sites/constants"
import type { ButtonCreateInput, ButtonUpdateData, FormCreateInput, FormUpdateData, PendingResolveInput, SiteCreateInput, SiteUpdateInput, SubmissionFields } from "../sites/schemas"
import type { ButtonTestDto, FormTestDto, MarketingSiteDto, MarketingSitesDto, PendingOutcomeDto, PendingSubmissionDetailDto, PendingSubmissionDto, SiteOptionsDto } from "../sites/types"
import { marketingKeys } from "./useMarketing"

/** Sites e formulários (ZC-94). As chaves ficam sob `marketingKeys.all`: o tempo real do módulo já as refaz. */
export const marketingSiteKeys = {
    all: (slug: string) => [...marketingKeys.all(slug), "sites"] as const,
    options: (slug: string) => [...marketingKeys.all(slug), "sites", "options"] as const,
    pending: (slug: string, siteId: string, page: number) => [...marketingKeys.all(slug), "sites", "pending", siteId, page] as const,
    pendingItem: (slug: string, id: string) => [...marketingKeys.all(slug), "sites", "pending-item", id] as const,
}

export const PENDING_PAGE_SIZE = 10
const path = (slug: string) => `/${slug}/marketing/sites`

export function useMarketingSites() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    // Coluna do funil alterada muda o diagnóstico do destino.
    useCompanyRealtime({ [FUNNEL_COLUMNS_EVENT]: () => void queryClient.invalidateQueries({ queryKey: marketingSiteKeys.all(slug) }) })
    return useQuery({ queryKey: marketingSiteKeys.all(slug), queryFn: async () => unwrapApi((await api.get<ApiResponse<MarketingSitesDto>>(path(slug))).data), enabled: Boolean(slug) })
}

export function useSiteOptions() {
    const slug = useCompanySlug()
    return useQuery({ queryKey: marketingSiteKeys.options(slug), queryFn: async () => unwrapApi((await api.get<ApiResponse<SiteOptionsDto>>(`${path(slug)}/options`)).data), enabled: Boolean(slug) })
}

export function usePendingSubmissions(siteId: string, page: number) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: marketingSiteKeys.pending(slug, siteId, page),
        queryFn: async () => (await api.get<PaginatedResponse<PendingSubmissionDto>>(`/${slug}/marketing/submissions`, { params: { siteId, page, limit: PENDING_PAGE_SIZE } })).data,
        placeholderData: keepPreviousData,
        enabled: Boolean(slug),
    })
}

export function usePendingSubmission(id: string) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: marketingSiteKeys.pendingItem(slug, id),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PendingSubmissionDetailDto>>(`/${slug}/marketing/submissions/${id}`)).data),
        enabled: Boolean(slug),
        // Dados pessoais: não ficam no cache depois de fechar.
        gcTime: 0,
    })
}

function useSiteMutation<TInput, TResult>(request: (slug: string, input: TInput) => Promise<TResult>) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({ mutationFn: (input: TInput) => request(slug, input), onSuccess: () => queryClient.invalidateQueries({ queryKey: marketingSiteKeys.all(slug) }) })
}

export const useCreateSite = () => useSiteMutation(async (slug, input: SiteCreateInput) => unwrapApi((await api.post<ApiResponse<MarketingSiteDto>>(path(slug), input)).data))
export const useUpdateSite = () => useSiteMutation(async (slug, { id, ...input }: SiteUpdateInput & { id: string }) => unwrapApi((await api.patch<ApiResponse<MarketingSiteDto>>(`${path(slug)}/${id}`, input)).data))
/** A prova é pedida depois que a pessoa confirma e vale só para esta operação. */
const confirmCredential = async (slug: string, id: string, operacao: CredentialOperation) =>
    unwrapApi((await api.post<ApiResponse<{ confirmacao: string }>>(`${path(slug)}/${id}/credential/confirmation`, { operacao })).data).confirmacao
export const useIssueCredential = () =>
    useSiteMutation(async (slug, { id, operacao }: { id: string; operacao: "emitir" | "trocar" }) => {
        const confirmacao = await confirmCredential(slug, id, operacao)
        return unwrapApi((await api.post<ApiResponse<{ credencial: string }>>(`${path(slug)}/${id}/credential`, { operacao, confirmacao })).data)
    })
export const useRevokeCredential = () =>
    useSiteMutation(async (slug, id: string) => {
        const confirmacao = await confirmCredential(slug, id, "revogar")
        return unwrapApi((await api.delete<ApiResponse<MarketingSiteDto>>(`${path(slug)}/${id}/credential`, { data: { confirmacao } })).data)
    })
export const useCreateForm = () => useSiteMutation(async (slug, { siteId, ...input }: FormCreateInput & { siteId: string }) => unwrapApi((await api.post<ApiResponse<MarketingSiteDto>>(`${path(slug)}/${siteId}/forms`, input)).data))
export const useUpdateForm = () => useSiteMutation(async (slug, { siteId, id, ...input }: FormUpdateData & { siteId: string; id: string }) => unwrapApi((await api.patch<ApiResponse<MarketingSiteDto>>(`${path(slug)}/${siteId}/forms/${id}`, input)).data))
export const useCreateButton = () => useSiteMutation(async (slug, { siteId, ...input }: ButtonCreateInput & { siteId: string }) => unwrapApi((await api.post<ApiResponse<MarketingSiteDto>>(`${path(slug)}/${siteId}/whatsapp-buttons`, input)).data))
export const useUpdateButton = () => useSiteMutation(async (slug, { siteId, id, ...input }: ButtonUpdateData & { siteId: string; id: string }) => unwrapApi((await api.patch<ApiResponse<MarketingSiteDto>>(`${path(slug)}/${siteId}/whatsapp-buttons/${id}`, input)).data))
export const useResolvePending = () => useSiteMutation(async (slug, { id, ...input }: PendingResolveInput & { id: string }) => unwrapApi((await api.post<ApiResponse<PendingOutcomeDto>>(`/${slug}/marketing/submissions/${id}/resolve`, input)).data))
export const useReprocessPending = () => useSiteMutation(async (slug, id: string) => unwrapApi((await api.post<ApiResponse<PendingOutcomeDto>>(`/${slug}/marketing/submissions/${id}/reprocess`)).data))

/** Teste local: não muda nada, então não refaz as consultas. */
export function useTestForm() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async ({ siteId, formId, campos }: { siteId: string; formId: string; campos: SubmissionFields }) => unwrapApi((await api.post<ApiResponse<FormTestDto>>(`${path(slug)}/${siteId}/forms/${formId}/test`, { campos })).data),
    })
}

export function useTestButton() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async ({ siteId, buttonId, texto }: { siteId: string; buttonId: string; texto: string }) => unwrapApi((await api.post<ApiResponse<ButtonTestDto>>(`${path(slug)}/${siteId}/whatsapp-buttons/${buttonId}/test`, { texto })).data),
    })
}
