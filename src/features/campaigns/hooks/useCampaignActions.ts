"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { CampaignChangeInput, CampaignData } from "../schemas"
import type { CampaignDetailDto } from "../types"
import { campaignKeys } from "./useCampaigns"

/** Ações de aprovação. */
export type ApprovalAction = "submit" | "approve" | "return" | "withdraw"

const SUCCESS: Record<ApprovalAction, string> = {
    submit: "Campanha submetida para aprovação.",
    approve: "Campanha aprovada e agendada. O público foi congelado.",
    return: "Campanha devolvida para rascunho.",
    withdraw: "Campanha retirada da aprovação e de volta ao rascunho.",
}

function useSync() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return (campaign: CampaignDetailDto) => {
        queryClient.setQueryData(campaignKeys.detail(slug, campaign.id), campaign)
        void queryClient.invalidateQueries({ queryKey: [...campaignKeys.all(slug), "list"] })
    }
}

/** Cria (POST) ou atualiza (PATCH) o rascunho com o mesmo schema do formulário. */
export function useSaveCampaign() {
    const slug = useCompanySlug()
    const sync = useSync()
    return useMutation({
        mutationFn: async ({ id, data }: { id: string | null; data: CampaignData }) => {
            const response = id
                ? await api.patch<ApiResponse<CampaignDetailDto>>(`/${slug}/campaigns/${id}`, data)
                : await api.post<ApiResponse<CampaignDetailDto>>(`/${slug}/campaigns`, data)
            return unwrapApi(response.data)
        },
        onSuccess: sync,
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a campanha.")),
    })
}

export function useCampaignAction() {
    const slug = useCompanySlug()
    const sync = useSync()
    return useMutation({
        mutationFn: async ({ id, action, observacao, justificativa, versao }: { id: string; action: ApprovalAction; observacao?: string; justificativa?: string; versao?: string | null }) =>
            unwrapApi(
                (
                    await api.post<ApiResponse<CampaignDetailDto>>(
                        `/${slug}/campaigns/${id}/${action}`,
                        action === "return" ? { observacao } : action === "approve" ? { ...(justificativa ? { justificativa } : {}), ...(versao ? { versao } : {}) } : {},
                    )
                ).data,
            ),
        onSuccess: (campaign, variables) => {
            sync(campaign)
            toast.success(variables.action === "approve" && variables.justificativa ? "Campanha autoaprovada e agendada. A justificativa ficou no histórico." : SUCCESS[variables.action])
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível concluir a ação.")),
    })
}

/** Ações da alteração de campanha em andamento (#293). */
export type ChangeActionKind = "submit" | "withdraw" | "approve" | "return"

const CHANGE_SUCCESS: Record<ChangeActionKind, string> = {
    submit: "Alteração enviada para aprovação. A campanha segue com a versão aprovada até lá.",
    withdraw: "Alteração retirada. A campanha pode ser editada de novo.",
    approve: "Alteração aprovada: ela já vale para a campanha.",
    return: "Alteração devolvida. A campanha não mudou.",
}

export interface ChangeActionInput {
    id: string
    action: ChangeActionKind
    change?: CampaignChangeInput
    observacao?: string
    justificativa?: string
    /** `enviadaEm` da alteração revisada. */
    versao?: string
}

export function useChangeAction() {
    const slug = useCompanySlug()
    const sync = useSync()
    return useMutation({
        mutationFn: async ({ id, action, change, observacao, justificativa, versao }: ChangeActionInput) => {
            const base = `/${slug}/campaigns/${id}/change`
            const response =
                action === "submit"
                    ? await api.post<ApiResponse<CampaignDetailDto>>(base, change)
                    : action === "withdraw"
                      ? await api.delete<ApiResponse<CampaignDetailDto>>(base)
                      : action === "approve"
                        ? await api.post<ApiResponse<CampaignDetailDto>>(`${base}/approve`, { ...(justificativa ? { justificativa } : {}), ...(versao ? { versao } : {}) })
                        : await api.post<ApiResponse<CampaignDetailDto>>(`${base}/return`, { observacao })
            return unwrapApi(response.data)
        },
        onSuccess: (campaign, variables) => {
            sync(campaign)
            toast.success(variables.action === "approve" && variables.justificativa ? "Alteração autoaprovada: ela já vale para a campanha. A justificativa ficou no histórico." : CHANGE_SUCCESS[variables.action])
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível concluir a ação da alteração.")),
    })
}
