"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { SALES_AGENT_SETTINGS_EVENT } from "../constants"
import type { CardInput, SalesAgentSectionInput } from "../schemas"
import type { KnowledgeCardDto, KnowledgeCardsDto, SalesAgentSettingsDto } from "../types"
import type { SimulateInput, SimulateResult } from "../services/simulator-service"

export const salesAgentKeys = {
    settings: (slug: string) => ["sales-agent", slug, "settings"] as const,
    cards: (slug: string) => ["sales-agent", slug, "cards"] as const,
    memories: (slug: string) => ["sales-agent", slug, "memories"] as const,
}

export function useSalesAgentSettings() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: salesAgentKeys.settings(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<SalesAgentSettingsDto>>(`/${slug}/settings/sales-agent`)).data),
        enabled: Boolean(slug),
    })
}

/** Tempo real: outra pessoa alterou a configuração ou as fichas → recarrega. */
export function useSalesAgentRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        [SALES_AGENT_SETTINGS_EVENT]: () => {
            void queryClient.invalidateQueries({ queryKey: salesAgentKeys.settings(slug) })
            void queryClient.invalidateQueries({ queryKey: salesAgentKeys.cards(slug) })
        },
    })
}

export function useSaveSalesAgentSections() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: SalesAgentSectionInput) => unwrapApi((await api.patch<ApiResponse<SalesAgentSettingsDto>>(`/${slug}/settings/sales-agent`, input)).data),
        onSuccess: (saved) => {
            queryClient.setQueryData(salesAgentKeys.settings(slug), saved)
            toast.success("Configuração do agente salva")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a configuração do agente.")),
    })
}

/** Liga/desliga com resposta otimista do interruptor (reverte e avisa se falhar). */
export function useToggleSalesAgent() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = salesAgentKeys.settings(slug)
    return useMutation({
        mutationFn: async (input: { ativo: boolean; confirmar?: boolean }) => unwrapApi((await api.post<ApiResponse<SalesAgentSettingsDto>>(`/${slug}/settings/sales-agent/toggle`, input)).data),
        onMutate: async (input) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<SalesAgentSettingsDto>(key)
            if (previous) queryClient.setQueryData<SalesAgentSettingsDto>(key, { ...previous, ativo: input.ativo })
            return { previous }
        },
        onError: (_error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
        },
        onSuccess: (saved) => {
            queryClient.setQueryData(key, saved)
            toast.success(saved.ativo ? "Agente Atendente ligado" : "Agente Atendente desligado")
        },
    })
}

export function useKnowledgeCards(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: salesAgentKeys.cards(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<KnowledgeCardsDto>>(`/${slug}/settings/sales-agent/cards`)).data),
        enabled: Boolean(slug) && enabled,
    })
}

export function useSaveKnowledgeCard() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ familia, input }: { familia: string; input: CardInput }) => unwrapApi((await api.put<ApiResponse<KnowledgeCardDto>>(`/${slug}/settings/sales-agent/cards/${encodeURIComponent(familia)}`, input)).data),
        onSuccess: (saved) => {
            queryClient.setQueryData<KnowledgeCardsDto>(salesAgentKeys.cards(slug), (current) => (current ? { ...current, fichas: current.fichas.map((card) => (card.familia === saved.familia ? saved : card)) } : current))
            toast.success(`Ficha de ${saved.familia} salva`)
        },
    })
}

export function useSuggestKnowledgeCards() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<{ sugeridas: number; aviso: string | null }>>(`/${slug}/settings/sales-agent/cards/suggest`)).data),
        onSuccess: (result) => {
            void queryClient.invalidateQueries({ queryKey: salesAgentKeys.cards(slug) })
            if (result.sugeridas) toast.success(`${result.sugeridas} ficha(s) sugerida(s). Revise e ative cada uma.`)
            else toast.info("Nenhuma família sem ficha para sugerir.")
            if (result.aviso) toast.warning(result.aviso)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível sugerir as fichas.")),
    })
}

/** Exclui a ficha com resposta otimista: a família volta a "Sem ficha" na hora e reverte, com toast, se falhar. */
export function useDeleteKnowledgeCard() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = salesAgentKeys.cards(slug)
    return useMutation({
        mutationFn: async (familia: string) => unwrapApi((await api.delete<ApiResponse<KnowledgeCardDto>>(`/${slug}/settings/sales-agent/cards/${encodeURIComponent(familia)}`)).data),
        onMutate: async (familia) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<KnowledgeCardsDto>(key)
            if (previous) {
                queryClient.setQueryData<KnowledgeCardsDto>(key, {
                    ...previous,
                    fichas: previous.fichas.map((card) => (card.familia === familia ? { ...card, id: null, paraQueServe: "", quandoIndicar: "", quandoNaoIndicar: "", diferenciais: [], faq: [], familiaSuperior: null, ativa: false, sugeridaPorIa: false, atualizadaEm: null } : card)),
                })
            }
            return { previous }
        },
        onError: (error, _familia, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível excluir a ficha."))
        },
        onSuccess: (saved) => {
            queryClient.setQueryData<KnowledgeCardsDto>(key, (current) => (current ? { ...current, fichas: current.fichas.map((card) => (card.familia === saved.familia ? saved : card)) } : current))
            toast.success(`Ficha de ${saved.familia} excluída`)
        },
    })
}

export function useSimulateTurn() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async (input: SimulateInput) => unwrapApi((await api.post<ApiResponse<SimulateResult>>(`/${slug}/settings/sales-agent/simulate`, input)).data),
        onError: (error) => toast.error(apiErrorMessage(error, "O simulador não respondeu. Tente novamente.")),
    })
}
