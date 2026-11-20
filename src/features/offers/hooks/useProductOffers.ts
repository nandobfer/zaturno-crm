"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { productKeys } from "@/features/products/hooks/useProducts"
import { finalPrice } from "../constants"
import { lineFor, type OfferLine } from "../lines"
import { ALL_UFS } from "@/features/products/pricing"
import type { ProductOfferCreateData } from "../schemas"
import type { OfferDto, ProductOfferDto } from "../types"
import { useInvalidateCatalog } from "./useOffers"

/** Preço de Todas as UFs pelas linhas novas (resposta otimista; o servidor devolve o oficial). */
const previewPrice = (cheio: number, linhas: OfferLine[]) => {
    const line = lineFor(linhas, ALL_UFS) ?? linhas[0]
    return line?.desconto ? finalPrice(cheio, line.desconto) : cheio
}

/** Ofertas que contêm o produto (aba "Ofertas" da tela do produto). */
export function useProductOffers(productId: string | null, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: productKeys.offers(slug, productId ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ProductOfferDto[]>>(`/${slug}/products/${productId}/offers`)).data),
        enabled: Boolean(slug && productId) && enabled,
    })
}

/** "Nova oferta" já com o produto. */
export function useCreateProductOffer(productId: string) {
    const slug = useCompanySlug()
    const invalidate = useInvalidateCatalog()
    return useMutation({
        mutationFn: async (input: ProductOfferCreateData) => unwrapApi((await api.post<ApiResponse<OfferDto>>(`/${slug}/products/${productId}/offers`, input)).data),
        onSuccess: (offer) => {
            invalidate()
            toast.success(`Oferta ${offer.codigo} criada com este produto`)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível criar a oferta")),
    })
}

/** Inclui o produto numa oferta existente. */
export function useAddProductToOffer(productId: string) {
    const slug = useCompanySlug()
    const invalidate = useInvalidateCatalog()
    return useMutation({
        mutationFn: async ({ offerId, linhas }: { offerId: string; linhas: OfferLine[] }) =>
            unwrapApi((await api.post<ApiResponse<{ incluido: boolean }>>(`/${slug}/products/${productId}/offers/${offerId}`, { linhas })).data),
        onSuccess: () => {
            invalidate()
            toast.success("Produto incluído na oferta")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível incluir o produto na oferta")),
    })
}

type Snapshot = { previous: ProductOfferDto[] | undefined }

/**
 * Desconto DESTE produto na oferta, com resposta otimista (preço final recalculado na hora); em
 * erro, o valor anterior volta animado e o toast explica.
 */
export function useUpdateProductDiscount(productId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const invalidate = useInvalidateCatalog()
    const key = productKeys.offers(slug, productId)
    return useMutation({
        mutationFn: async ({ offerId, linhas }: { offerId: string; linhas: OfferLine[] }) =>
            unwrapApi((await api.put<ApiResponse<{ atualizado: boolean }>>(`/${slug}/products/${productId}/offers/${offerId}`, { linhas })).data),
        onMutate: async ({ offerId, linhas }): Promise<Snapshot> => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<ProductOfferDto[]>(key)
            queryClient.setQueryData<ProductOfferDto[]>(key, (rows) =>
                rows?.map((row) =>
                    row.id === offerId
                        ? {
                              ...row,
                              item: {
                                  ...row.item,
                                  linhas,
                                  preco: previewPrice(row.item.precoCheio, linhas),
                              },
                          }
                        : row,
                ),
            )
            return { previous }
        },
        onError: (error, _input, context) => {
            queryClient.setQueryData(key, context?.previous)
            toast.error(apiErrorMessage(error, "Não foi possível alterar o desconto"))
        },
        onSuccess: () => toast.success("Desconto atualizado"),
        onSettled: () => invalidate(),
    })
}

/** Tira o produto da oferta (otimista: a linha sai animada e volta se falhar). */
export function useRemoveProductFromOffer(productId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const invalidate = useInvalidateCatalog()
    const key = productKeys.offers(slug, productId)
    return useMutation({
        mutationFn: async (offerId: string) => unwrapApi((await api.delete<ApiResponse<{ removido: boolean }>>(`/${slug}/products/${productId}/offers/${offerId}`)).data),
        onMutate: async (offerId): Promise<Snapshot> => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<ProductOfferDto[]>(key)
            queryClient.setQueryData<ProductOfferDto[]>(key, (rows) => rows?.filter((row) => row.id !== offerId))
            return { previous }
        },
        onError: (error, _input, context) => {
            queryClient.setQueryData(key, context?.previous)
            toast.error(apiErrorMessage(error, "Não foi possível tirar o produto da oferta"))
        },
        onSuccess: () => toast.success("Produto retirado da oferta"),
        onSettled: () => invalidate(),
    })
}
