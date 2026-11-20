"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { PROPOSAL_TEMPLATES_EVENT } from "../constants"
import type { ProposalCategoryInput } from "../schemas"
import type { ProposalCategoryDto, ProposalCategoryListDto } from "../types"
import { proposalTemplateKeys } from "./useProposalTemplates"

/** Categorias dos modelos de proposta (Configurações › Vendas), com tempo real. */

export const proposalCategoryKeys = { list: (slug: string) => ["proposal-categories", slug] as const }

export function useProposalCategories() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({ [PROPOSAL_TEMPLATES_EVENT]: () => void queryClient.invalidateQueries({ queryKey: proposalCategoryKeys.list(slug) }) })
    return useQuery({
        queryKey: proposalCategoryKeys.list(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ProposalCategoryListDto>>(`/${slug}/settings/proposal-categories`)).data),
        enabled: Boolean(slug),
    })
}

export function useSaveProposalCategory() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ id, input }: { id: string | null; input: ProposalCategoryInput }) => {
            const base = `/${slug}/settings/proposal-categories`
            return id ? unwrapApi((await api.put<ApiResponse<ProposalCategoryDto>>(`${base}/${id}`, input)).data) : unwrapApi((await api.post<ApiResponse<ProposalCategoryDto>>(base, input)).data)
        },
        onSuccess: (saved, { id }) => {
            toast.success(id ? `Categoria "${saved.nome}" salva` : `Categoria "${saved.nome}" criada`)
            void queryClient.invalidateQueries({ queryKey: proposalCategoryKeys.list(slug) })
            void queryClient.invalidateQueries({ queryKey: proposalTemplateKeys.list(slug) })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a categoria")),
    })
}

export function useDeleteProposalCategory() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (category: ProposalCategoryDto) => {
            await api.delete(`/${slug}/settings/proposal-categories/${category.id}`)
            return category
        },
        onSuccess: (category) => {
            toast.success(`Categoria "${category.nome}" excluída`)
            void queryClient.invalidateQueries({ queryKey: proposalCategoryKeys.list(slug) })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível excluir a categoria")),
    })
}
