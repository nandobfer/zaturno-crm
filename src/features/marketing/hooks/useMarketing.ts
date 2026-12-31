"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { MARKETING_UPDATED_EVENT, type ConsentPurpose } from "../constants"
import type { ConsentRegisterInput, MarketingSettingsPatch } from "../schemas"
import type { ContactConsentsDto, ContactPrivacyDto, LeadJourneyDto, MarketingSettingsDto, OriginReferenceDto, PrivacyErasureDto } from "../types"

/** Marketing na empresa (ZC-93): leituras, gravações e tempo real. Quem chama a gravação mostra o toast. */

export const marketingKeys = {
    all: (slug: string) => ["marketing", slug] as const,
    settings: (slug: string) => ["marketing", slug, "settings"] as const,
    campaigns: (slug: string) => ["marketing", slug, "campaigns"] as const,
    forms: (slug: string) => ["marketing", slug, "forms"] as const,
    journey: (slug: string, leadId: string, page: number) => ["marketing", slug, "journey", leadId, page] as const,
    consents: (slug: string, contactId: string) => ["marketing", slug, "consents", contactId] as const,
    privacy: (slug: string, contactId: string) => ["marketing", slug, "privacy", contactId] as const,
}

const contactPath = (slug: string, contactId: string) => `/${slug}/contacts/${contactId}/marketing`

export function useLeadJourney(leadId: string, page: number) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: marketingKeys.journey(slug, leadId, page),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<LeadJourneyDto>>(`/${slug}/leads/${leadId}/marketing`, { params: { page } })).data),
        placeholderData: keepPreviousData,
        enabled: Boolean(slug && leadId),
    })
}

/** Campanhas publicitárias dos leads que a pessoa alcança (filtro do funil). */
export function useMarketingCampaigns(enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: marketingKeys.campaigns(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<OriginReferenceDto[]>>(`/${slug}/marketing/campaigns`)).data),
        enabled: Boolean(slug) && enabled,
    })
}

/** Formulários da Meta dos leads que a pessoa alcança (filtro do funil). */
export function useMarketingForms(enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: marketingKeys.forms(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<OriginReferenceDto[]>>(`/${slug}/marketing/forms`)).data),
        enabled: Boolean(slug) && enabled,
    })
}

export function useContactConsents(contactId: string) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: marketingKeys.consents(slug, contactId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ContactConsentsDto>>(`${contactPath(slug, contactId)}/consents`)).data),
        enabled: Boolean(slug && contactId),
    })
}

function useConsentMutation<TInput>(contactId: string, request: (path: string, input: TInput) => Promise<ContactConsentsDto>) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (input: TInput) => request(contactPath(slug, contactId), input),
        onSuccess: (saved) => {
            queryClient.setQueryData(marketingKeys.consents(slug, contactId), saved)
            void queryClient.invalidateQueries({ queryKey: [...marketingKeys.all(slug), "journey"] })
        },
    })
}

export const useRegisterConsent = (contactId: string) =>
    useConsentMutation<ConsentRegisterInput>(contactId, async (path, input) => unwrapApi((await api.post<ApiResponse<ContactConsentsDto>>(`${path}/consents`, input)).data))

export const useRevokeConsent = (contactId: string) =>
    useConsentMutation<ConsentPurpose>(contactId, async (path, finalidade) => unwrapApi((await api.post<ApiResponse<ContactConsentsDto>>(`${path}/revoke`, { finalidade })).data))

export function useContactPrivacy(contactId: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: marketingKeys.privacy(slug, contactId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ContactPrivacyDto>>(`${contactPath(slug, contactId)}/privacy`)).data),
        enabled: Boolean(slug && contactId) && enabled,
    })
}

export function useEraseMarketing(contactId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.delete<ApiResponse<PrivacyErasureDto>>(`${contactPath(slug, contactId)}/privacy`)).data),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: marketingKeys.all(slug) }),
    })
}

export function useMarketingSettings() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: marketingKeys.settings(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MarketingSettingsDto>>(`/${slug}/marketing/settings`)).data),
        enabled: Boolean(slug),
    })
}

export function useSaveMarketingSettings() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (patch: MarketingSettingsPatch) => unwrapApi((await api.patch<ApiResponse<MarketingSettingsDto>>(`/${slug}/marketing/settings`, patch)).data),
        onSuccess: (saved) => queryClient.setQueryData(marketingKeys.settings(slug), saved),
    })
}

/** Origem ou autorização de um lead, configuração da empresa e política global: tudo do módulo é consultado de novo. */
export function useMarketingRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: marketingKeys.all(slug) })
    useCompanyRealtime({
        "pusher:subscription_succeeded": refresh,
        "company-plan-changed": refresh,
        "alerts-changed": refresh,
        "conversation-updated": refresh,
        "lead-created": refresh,
        "lead-moved": refresh,
        "lead-assigned": refresh,
        "lead-updated": refresh,
        [MARKETING_UPDATED_EVENT]: refresh,
    })
}
