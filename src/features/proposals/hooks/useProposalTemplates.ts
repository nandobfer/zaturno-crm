"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { PROPOSAL_TEMPLATES_EVENT } from "../constants"
import type { ProposalTemplateInput } from "../schemas"
import type { ProposalTemplateDto, ProposalTemplateListDto } from "../types"

/** Modelos de proposta (Configurações › Vendas): lista com tempo real, salvar, excluir e imagem. */

export const proposalTemplateKeys = { list: (slug: string) => ["proposal-templates", slug] as const }

export function useProposalTemplateList() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    // Outro responsável alterou um modelo: a lista se refaz sozinha.
    useCompanyRealtime({ [PROPOSAL_TEMPLATES_EVENT]: () => void queryClient.invalidateQueries({ queryKey: proposalTemplateKeys.list(slug) }) })
    return useQuery({
        queryKey: proposalTemplateKeys.list(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ProposalTemplateListDto>>(`/${slug}/settings/proposal-templates`)).data),
        enabled: Boolean(slug),
    })
}

function useInvalidate() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return { slug, invalidate: () => void queryClient.invalidateQueries({ queryKey: proposalTemplateKeys.list(slug) }) }
}

/** Salva o modelo e, se houver, sobe a imagem escolhida (o modelo novo precisa existir antes). */
export function useSaveProposalTemplate() {
    const { slug, invalidate } = useInvalidate()
    return useMutation({
        mutationFn: async ({ id, input, image }: { id: string | null; input: ProposalTemplateInput; image: File | null }) => {
            const base = `/${slug}/settings/proposal-templates`
            let saved = id
                ? unwrapApi((await api.put<ApiResponse<ProposalTemplateDto>>(`${base}/${id}`, input)).data)
                : unwrapApi((await api.post<ApiResponse<ProposalTemplateDto>>(base, input)).data)
            if (image) {
                const form = new FormData()
                form.append("file", image)
                saved = unwrapApi((await api.post<ApiResponse<ProposalTemplateDto>>(`${base}/${saved.id}/image`, form)).data)
            }
            return saved
        },
        onSuccess: (saved, { id }) => {
            toast.success(id ? `Modelo "${saved.nome}" salvo` : `Modelo "${saved.nome}" criado`)
            invalidate()
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar o modelo")),
    })
}

export function useRemoveProposalTemplateImage() {
    const { slug, invalidate } = useInvalidate()
    return useMutation({
        mutationFn: async (id: string) => unwrapApi((await api.delete<ApiResponse<ProposalTemplateDto>>(`/${slug}/settings/proposal-templates/${id}/image`)).data),
        onSuccess: () => {
            toast.success("Imagem removida")
            invalidate()
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível remover a imagem")),
    })
}

export function useDeleteProposalTemplate() {
    const { slug, invalidate } = useInvalidate()
    return useMutation({
        mutationFn: async (template: ProposalTemplateDto) => {
            await api.delete(`/${slug}/settings/proposal-templates/${template.id}`)
            return template
        },
        onSuccess: (template) => {
            toast.success(`Modelo "${template.nome}" excluído`)
            invalidate()
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível excluir o modelo")),
    })
}
