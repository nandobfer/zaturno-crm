"use client"

import { useEffect } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { GUIDE_INTEGRATION_ID, GUIDES_UPDATED_EVENT } from "../constants"
import type { GuideContent } from "../schemas"
import type { GuideDetailDto, GuideRouteOptionDto, GuideSummaryDto, GuideTargetOptionDto, GuideVersionDto } from "../types"
import { guidesKeys } from "./guides-keys"

/**
 * Integração "Guias" (ZC-24): card da administração. Não use `/integrations/guides` sozinho: é a rota do detalhe
 * genérico da integração (`/api/integrations/[id]`); as rotas próprias ficam em subcaminho.
 */
const BASE = "/integrations/guides"

export type GuideSituation = "ativos" | "inativos" | "arquivados" | "todos"

export function useGuidesList(situacao: GuideSituation, enabled = true) {
    return useQuery({
        queryKey: guidesKeys.list(situacao),
        enabled,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<{ guias: GuideSummaryDto[]; aviso: string | null }>>(`${BASE}/guias`, { params: { situacao } })).data),
    })
}

export function useGuideDetail(id: string | null) {
    return useQuery({
        queryKey: guidesKeys.detail(id ?? ""),
        enabled: Boolean(id),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<GuideDetailDto>>(`${BASE}/guias/${id}`)).data),
    })
}

export function useGuideVersion(id: string | null, versao: number | null) {
    return useQuery({
        queryKey: guidesKeys.version(id ?? "", versao ?? 0),
        enabled: Boolean(id && versao),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<GuideVersionDto>>(`${BASE}/guias/${id}/versoes/${versao}`)).data),
    })
}

export function useGuideRoutes(enabled = true) {
    return useQuery({ queryKey: guidesKeys.routes(), enabled, staleTime: 60_000, queryFn: async () => unwrapApi((await api.get<ApiResponse<GuideRouteOptionDto[]>>(`${BASE}/rotas`)).data) })
}

export function useGuideTargets(rota: string | null) {
    return useQuery({
        queryKey: guidesKeys.targets(rota ?? ""),
        enabled: Boolean(rota),
        staleTime: 5 * 60_000,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<GuideTargetOptionDto[]>>(`${BASE}/elementos`, { params: { rota } })).data),
    })
}

/** Empresas que o editor acessa (prévia e seleção nas telas de empresa). */
export function useGuideCompanies(enabled: boolean) {
    return useQuery({
        queryKey: [...guidesKeys.admin(), "companies"],
        enabled,
        staleTime: 5 * 60_000,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<{ id: string; slug: string; nome: string }[]>>(`${BASE}/empresas`)).data),
    })
}

/** Mutação do card: toast de sucesso, toast do erro da API e o card recarrega (409 traz os dados novos). */
function useGuideMutation<I, O>(fn: (input: I) => Promise<O>, messages: { success: (output: O) => string; error: string }) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: fn,
        onSuccess: (output) => {
            toast.success(messages.success(output))
            void queryClient.invalidateQueries({ queryKey: guidesKeys.admin() })
        },
        onError: (error) => {
            toast.error(apiErrorMessage(error, messages.error))
            void queryClient.invalidateQueries({ queryKey: guidesKeys.admin() })
        },
    })
}

export function useCreateGuide() {
    return useGuideMutation(async (input: { rota: string; titulo: string }) => unwrapApi((await api.post<ApiResponse<{ id: string; rev: number }>>(`${BASE}/guias`, input)).data), {
        success: () => "Guia criado",
        error: "Não foi possível criar o guia",
    })
}

export function useSaveGuideDraft(id: string) {
    return useGuideMutation(async (input: { rev: number; conteudo: GuideContent }) => unwrapApi((await api.put<ApiResponse<{ rev: number }>>(`${BASE}/guias/${id}/rascunho`, input)).data), {
        success: () => "Rascunho salvo",
        error: "Não foi possível salvar o rascunho",
    })
}

export function useDiscardGuideDraft(id: string) {
    return useGuideMutation(async (rev: number) => unwrapApi((await api.delete<ApiResponse<{ rev: number }>>(`${BASE}/guias/${id}/rascunho`, { params: { rev } })).data), {
        success: () => "Rascunho de volta à versão vigente",
        error: "Não foi possível desfazer o rascunho",
    })
}

export function usePublishGuide(id: string) {
    return useGuideMutation(
        async (input: { rev: number; notas: string; reexibir: boolean; conteudo?: GuideContent }) => unwrapApi((await api.post<ApiResponse<{ versao: number; rev: number }>>(`${BASE}/guias/${id}/versoes`, input)).data),
        { success: ({ versao }) => `Versão ${versao} publicada`, error: "Não foi possível publicar a nova versão" },
    )
}

export function useActivateGuideVersion(id: string) {
    return useGuideMutation(
        async (input: { versao: number; rev: number }) => unwrapApi((await api.post<ApiResponse<{ versao: number; rev: number }>>(`${BASE}/guias/${id}/versoes/${input.versao}/ativar`, { rev: input.rev })).data),
        { success: ({ versao }) => `Versão ${versao} agora é a vigente`, error: "Não foi possível tornar a versão ativa" },
    )
}

export function useGuideStatus(id: string) {
    return useGuideMutation(async (input: { rev: number; ativo?: boolean; arquivado?: boolean }) => unwrapApi((await api.patch<ApiResponse<{ rev: number }>>(`${BASE}/guias/${id}`, input)).data), {
        success: () => "Guia atualizado",
        error: "Não foi possível alterar o guia",
    })
}

/** Guia alterado por outra pessoa (ou pela IA): o card recarrega. */
export function useGuidesRealtime(enabled: boolean) {
    const queryClient = useQueryClient()
    useEffect(() => {
        if (!enabled || !isPusherClientAvailable()) return
        const name = integrationChannel(GUIDE_INTEGRATION_ID)
        const channel = acquireChannel(name)
        const refresh = () => void queryClient.invalidateQueries({ queryKey: guidesKeys.admin() })
        channel.bind(GUIDES_UPDATED_EVENT, refresh)
        return () => {
            channel.unbind(GUIDES_UPDATED_EVENT, refresh)
            releaseChannel(name)
        }
    }, [enabled, queryClient])
}
