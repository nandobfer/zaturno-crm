"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { offerSituation, type OfferSituation } from "../constants"
import type { OfferData } from "../schemas"
import type { OfferDto, OfferListResponse, QuotableOffersDto } from "../types"

export interface OfferFilters {
    busca: string
    situacao: OfferSituation[]
    /** Id do produto (ofertas que contêm o produto). */
    produto: string
    de: string
    ate: string
}

export const offerKeys = {
    all: (slug: string) => ["offers", slug] as const,
    list: (slug: string, filters: OfferFilters) => ["offers", slug, "list", filters] as const,
    detail: (slug: string, id: string) => ["offers", slug, "detail", id] as const,
    quotable: (slug: string, clientId: string, filialId = "", quoteId = "") => ["offers", slug, "quotable", clientId, filialId, quoteId] as const,
}

export function useOffers(filters: OfferFilters, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: offerKeys.list(slug, filters),
        queryFn: async () =>
            unwrapApi(
                (
                    await api.get<ApiResponse<OfferListResponse>>(`/${slug}/offers`, {
                        params: {
                            busca: filters.busca || undefined,
                            situacao: filters.situacao.length ? filters.situacao.join(",") : undefined,
                            produto: filters.produto || undefined,
                            de: filters.de || undefined,
                            ate: filters.ate || undefined,
                        },
                    })
                ).data,
            ),
        placeholderData: keepPreviousData,
        enabled: Boolean(slug) && enabled,
    })
}

export function useOffer(id: string | null | undefined) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: offerKeys.detail(slug, id ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<OfferDto>>(`/${slug}/offers/${id}`)).data),
        enabled: Boolean(slug && id),
    })
}

/**
 * Ofertas cotáveis para o cliente na filial da venda (`filialId`; padrão: a do cliente), com o preço
 * na UF dela; `quoteId` = cotação em edição (mantém a filial que ela já tem).
 */
export function useQuotableOffers(clientId: string | null | undefined, options: { filialId?: string; quoteId?: string; enabled?: boolean } = {}) {
    const slug = useCompanySlug()
    const { filialId, quoteId, enabled = true } = options
    return useQuery({
        queryKey: offerKeys.quotable(slug, clientId ?? "", filialId, quoteId),
        queryFn: async () =>
            unwrapApi(
                (
                    await api.get<ApiResponse<QuotableOffersDto>>(`/${slug}/offers/quotable`, {
                        params: { clientId, filialId, quoteId },
                    })
                ).data,
            ),
        enabled: Boolean(slug && clientId) && enabled,
        placeholderData: keepPreviousData,
    })
}

/** Invalida tudo o que mostra ofertas (lista, detalhe e a aba "Ofertas" dos produtos). */
export function useInvalidateCatalog() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return () => {
        void queryClient.invalidateQueries({ queryKey: offerKeys.all(slug) })
        void queryClient.invalidateQueries({ queryKey: ["products", slug] })
    }
}

/** Cria (sem id) ou grava (com id) a oferta inteira — tela de ofertas. */
export function useSaveOffer(id: string | null) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const invalidate = useInvalidateCatalog()
    return useMutation({
        mutationFn: async (input: OfferData) =>
            unwrapApi((id ? await api.put<ApiResponse<OfferDto>>(`/${slug}/offers/${id}`, input) : await api.post<ApiResponse<OfferDto>>(`/${slug}/offers`, input)).data),
        onSuccess: (offer) => {
            queryClient.setQueryData(offerKeys.detail(slug, offer.id), offer)
            invalidate()
            toast.success(id ? "Oferta atualizada" : `Oferta ${offer.codigo} criada`)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a oferta")),
    })
}

/**
 * Interruptor ativa/inativa com resposta OTIMISTA: listas e detalhe mudam na hora (situação
 * recalculada no cliente); em erro, volta ao estado anterior (a UI anima a volta) e avisa.
 */
export function useSetOfferActive() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const invalidate = useInvalidateCatalog()
    return useMutation({
        mutationFn: async ({ id, ativa }: { id: string; ativa: boolean }) => unwrapApi((await api.patch<ApiResponse<OfferDto>>(`/${slug}/offers/${id}/active`, { ativa })).data),
        onMutate: async ({ id, ativa }) => {
            await queryClient.cancelQueries({ queryKey: offerKeys.all(slug) })
            const snapshot = queryClient.getQueriesData({
                queryKey: offerKeys.all(slug),
            })
            const patch = (offer: OfferDto): OfferDto =>
                offer.id === id
                    ? {
                          ...offer,
                          ativa,
                          situacao: offerSituation({ ativa, vigencia: offer.vigencia }),
                      }
                    : offer
            queryClient.setQueriesData<unknown>({ queryKey: offerKeys.all(slug) }, (data: unknown) => {
                if (!data || typeof data !== "object") return data
                if ("items" in data && Array.isArray((data as OfferListResponse).items))
                    return {
                        ...(data as OfferListResponse),
                        items: (data as OfferListResponse).items.map(patch),
                    }
                if ("id" in data) return patch(data as OfferDto)
                return data
            })
            return { snapshot }
        },
        onError: (error, _input, context) => {
            for (const [key, data] of context?.snapshot ?? []) queryClient.setQueryData(key, data)
            toast.error(apiErrorMessage(error, "Não foi possível alterar a oferta"))
        },
        onSuccess: (offer) => toast.success(offer.ativa ? "Oferta ativada" : "Oferta desativada"),
        onSettled: () => invalidate(),
    })
}

export function useDeleteOffer() {
    const slug = useCompanySlug()
    const invalidate = useInvalidateCatalog()
    return useMutation({
        mutationFn: async (id: string) => unwrapApi((await api.delete<ApiResponse<{ removida: boolean }>>(`/${slug}/offers/${id}`)).data),
        onSuccess: () => {
            invalidate()
            toast.success("Oferta excluída")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível excluir a oferta")),
    })
}
