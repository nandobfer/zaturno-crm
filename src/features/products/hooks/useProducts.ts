"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { isFieldError } from "@/lib/forms/server-errors"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { ProductData, ProductPriceInput, ProductSort } from "../schemas"
import type { ProductDto, ProductListResponse, ProductOptionDto } from "../types"
import type { StockFilterStatus } from "@/features/stock/constants"

export interface ProductFilters {
    busca: string
    categoria: string[]
    situacao: Array<"ativo" | "inativo">
    /** `vigente` = só produtos com oferta vigente. */
    oferta: string
    /** UF do preço exibido; `*` = Todas as UFs. */
    uf: string
    ordem: ProductSort
    /** Filtros dos campos personalizados (formato `features/custom-fields/filters.ts`). */
    campos: string[]
    /** Filial da coluna Disponível (vazio = a primeira filial da pessoa) e a situação do estoque nela (issue #116). */
    estoqueFilial: string
    estoque: StockFilterStatus[]
    /** Seletor da campanha (issue #153): filiais do segmento (`["todas"]` = todas), "Com estoque" e os escolhidos. */
    estoqueFiliais?: string[]
    comEstoque?: boolean
    ids?: string[]
}

export const productKeys = {
    all: (slug: string) => ["products", slug] as const,
    list: (slug: string, filters: ProductFilters) => ["products", slug, "list", filters] as const,
    detail: (slug: string, id: string) => ["products", slug, "detail", id] as const,
    offers: (slug: string, id: string) => ["products", slug, "offers", id] as const,
    options: (slug: string, busca: string, ids: string[]) => ["products", slug, "options", busca, ids] as const,
}

export function useProducts(filters: ProductFilters, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: productKeys.list(slug, filters),
        queryFn: async () =>
            unwrapApi(
                (
                    await api.get<ApiResponse<ProductListResponse>>(`/${slug}/products`, {
                        params: {
                            busca: filters.busca || undefined,
                            categoria: filters.categoria.length ? filters.categoria.join(",") : undefined,
                            situacao: filters.situacao.length ? filters.situacao.join(",") : undefined,
                            oferta: filters.oferta || undefined,
                            uf: filters.uf !== "*" ? filters.uf : undefined,
                            ordem: filters.ordem !== "nome" ? filters.ordem : undefined,
                            campos: filters.campos.length ? filters.campos.join(",") : undefined,
                            estoqueFilial: filters.estoqueFilial || undefined,
                            estoque: filters.estoque.length ? filters.estoque.join(",") : undefined,
                            estoqueFiliais: filters.estoqueFiliais?.length ? filters.estoqueFiliais.join(",") : undefined,
                            comEstoque: filters.comEstoque ? "sim" : undefined,
                            ids: filters.ids?.length ? filters.ids.join(",") : undefined,
                        },
                    })
                ).data,
            ),
        placeholderData: keepPreviousData,
        enabled: Boolean(slug) && enabled,
    })
}

export function useProduct(id: string | null | undefined) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: productKeys.detail(slug, id ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ProductDto>>(`/${slug}/products/${id}`)).data),
        enabled: Boolean(slug && id),
    })
}

/** Busca leve de produtos (seletores das ofertas). */
export function useProductOptions(busca: string, ids: string[] = [], enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: productKeys.options(slug, busca, ids),
        queryFn: async () =>
            unwrapApi(
                (
                    await api.get<ApiResponse<ProductOptionDto[]>>(`/${slug}/products/options`, {
                        params: {
                            busca: busca || undefined,
                            ids: ids.length ? ids.join(",") : undefined,
                        },
                    })
                ).data,
            ),
        placeholderData: keepPreviousData,
        enabled: Boolean(slug) && enabled,
    })
}

export function useSaveProduct(id: string | null) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: ProductData) =>
            unwrapApi((id ? await api.put<ApiResponse<ProductDto>>(`/${slug}/products/${id}`, input) : await api.post<ApiResponse<ProductDto>>(`/${slug}/products`, input)).data),
        onSuccess: (product) => {
            queryClient.setQueryData(productKeys.detail(slug, product.id), product)
            void queryClient.invalidateQueries({ queryKey: productKeys.all(slug) })
            // Preço novo muda o preço final das ofertas.
            void queryClient.invalidateQueries({ queryKey: ["offers", slug] })
        },
        // Erro de um campo (ex.: SKU duplicado) fica no próprio campo, sem toast.
        onError: (error) => !isFieldError(error) && toast.error(apiErrorMessage(error, "Não foi possível salvar o produto")),
    })
}

/** Atualiza o produto em cache e refaz listas e ofertas (o preço muda o preço final das ofertas). */
function useApplyProduct() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return (product: ProductDto) => {
        queryClient.setQueryData(productKeys.detail(slug, product.id), product)
        void queryClient.invalidateQueries({ queryKey: productKeys.all(slug) })
        void queryClient.invalidateQueries({ queryKey: ["offers", slug] })
    }
}

/** Grava o preço de uma UF a partir de um dia (aba Preços). Erros ficam com o formulário. */
export function useSetProductPrice(id: string) {
    const slug = useCompanySlug()
    const apply = useApplyProduct()
    return useMutation({
        mutationFn: async (input: ProductPriceInput) => unwrapApi((await api.put<ApiResponse<ProductDto>>(`/${slug}/products/${id}/prices`, input)).data),
        onSuccess: apply,
    })
}

/** Cancela um preço agendado (`vigenteDesde`) ou tira a UF inteira. */
export function useRemoveProductPrice(id: string) {
    const slug = useCompanySlug()
    const apply = useApplyProduct()
    return useMutation({
        mutationFn: async (input: { uf: string; vigenteDesde?: string }) => unwrapApi((await api.delete<ApiResponse<ProductDto>>(`/${slug}/products/${id}/prices`, { params: input })).data),
        onSuccess: (product, input) => {
            apply(product)
            toast.success(input.vigenteDesde ? "Agendamento cancelado" : `Preço de ${input.uf} removido: vale o de Todas as UFs`)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível remover o preço")),
    })
}

export function useDeleteProduct() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => unwrapApi((await api.delete<ApiResponse<{ removido: boolean }>>(`/${slug}/products/${id}`)).data),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: productKeys.all(slug) })
            toast.success("Produto excluído")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível excluir o produto")),
    })
}

/** Envia (arquivo) ou remove (`file: null`) a imagem do produto. */
export function useProductImage() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ id, file }: { id: string; file: File | null }) => {
            if (!file) return unwrapApi((await api.delete<ApiResponse<ProductDto>>(`/${slug}/products/${id}/image`)).data)
            const form = new FormData()
            form.append("file", file)
            return unwrapApi((await api.post<ApiResponse<ProductDto>>(`/${slug}/products/${id}/image`, form, { headers: { "Content-Type": "multipart/form-data" } })).data)
        },
        onSuccess: (product, { file }) => {
            queryClient.setQueryData(productKeys.detail(slug, product.id), product)
            void queryClient.invalidateQueries({ queryKey: productKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: ["offers", slug] })
            toast.success(file ? "Imagem atualizada" : "Imagem removida")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível atualizar a imagem")),
    })
}

export type { ProductOptionDto }
