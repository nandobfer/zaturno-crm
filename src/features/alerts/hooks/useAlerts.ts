"use client"

import { useMemo } from "react"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyChannels, useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { userChannel } from "@/lib/pusher/channel-names"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { ALERTS_CHANGED_EVENT, ALERT_MESSAGES, bulkIgnoredMessage, type ActiveAlertType, type AlertTab, type AlertView } from "../constants"
import type { AlertSettingsInput, BulkIgnoreAlertsInput, IgnoreAlertData } from "../schemas"
import type { AlertDto, AlertListDto, AlertSettingsDto, AlertSummaryDto, BulkIgnoreResultDto } from "../types"

export interface AlertListFilters {
    aba: AlertTab
    visao: AlertView
    tipo?: ActiveAlertType
    responsavel?: string
}

export const alertKeys = {
    all: (slug: string) => ["alerts", slug] as const,
    summary: (slug: string) => ["alerts", slug, "summary"] as const,
    lists: (slug: string) => ["alerts", slug, "list"] as const,
    list: (slug: string, filters: AlertListFilters) => ["alerts", slug, "list", filters] as const,
    detail: (slug: string, id: string) => ["alerts", slug, "detail", id] as const,
    settings: (slug: string) => ["alert-settings", slug] as const,
}

/** Sino e menu: um único resumo compartilhado (contagens e até 8 por aba). */
export function useAlertSummary(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: alertKeys.summary(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<AlertSummaryDto>>(`/${slug}/alerts/summary`)).data),
        enabled: Boolean(slug) && enabled,
        staleTime: 60_000,
    })
}

/** Tela Alertas: páginas de 50 com rolagem infinita (`pagina` 0, 1, 2…). */
export function useAlertList(filters: AlertListFilters) {
    const slug = useCompanySlug()
    return useInfiniteQuery({
        queryKey: alertKeys.list(slug, filters),
        initialPageParam: 0,
        queryFn: async ({ pageParam }) => unwrapApi((await api.get<ApiResponse<AlertListDto>>(`/${slug}/alerts`, { params: { ...filters, pagina: pageParam } })).data),
        getNextPageParam: (last, pages) => (last.temMais ? pages.length : undefined),
        enabled: Boolean(slug),
        staleTime: 30_000,
        placeholderData: (previous) => previous,
    })
}

/** Detalhe do alerta escolhido pelo endereço quando ele não está na lista aberta. */
export function useAlertDetail(id: string | null, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: alertKeys.detail(slug, id ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<AlertDto>>(`/${slug}/alerts/${id}`)).data),
        enabled: Boolean(slug && id) && enabled,
        retry: false,
    })
}

/**
 * Tempo real: a rotina abriu/fechou alertas ou outra pessoa resolveu/ignorou → sino, menu e tela refazem.
 * Canais da empresa (pelo escopo) + o canal pessoal (alertas próprios fora das filiais assinadas).
 */
export function useAlertsRealtime(enabled = true) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const scopeChannels = useCompanyChannels()
    const myId = useCurrentUser().data?._id ?? null
    const channels = useMemo(() => (enabled ? [...scopeChannels, ...(myId ? [userChannel(myId)] : [])] : []), [enabled, scopeChannels, myId])
    useCompanyRealtime({ [ALERTS_CHANGED_EVENT]: () => void queryClient.invalidateQueries({ queryKey: alertKeys.all(slug) }) }, channels)
}

type CloseInput = { id: string; acao: "resolve" } | { id: string; acao: "ignore"; data: IgnoreAlertData }

const withoutAlert = (items: AlertDto[], id: string) => items.filter((item) => item.id !== id)

/**
 * Marcar como resolvido / Ignorar com resposta otimista: o alerta sai na hora do sino, do menu e da
 * lista de abertos; se não der para salvar, volta e aparece "Não foi possível fechar o alerta.".
 */
export function useCloseAlert() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: CloseInput) =>
            unwrapApi((await api.post<ApiResponse<AlertDto>>(`/${slug}/alerts/${input.id}/${input.acao}`, input.acao === "ignore" ? input.data : {})).data),
        onMutate: async (input) => {
            await queryClient.cancelQueries({ queryKey: alertKeys.all(slug) })
            const snapshots: Array<[QueryKey, unknown]> = queryClient.getQueriesData({ queryKey: alertKeys.all(slug) })
            queryClient.setQueryData<AlertSummaryDto>(alertKeys.summary(slug), (summary) => {
                if (!summary) return summary
                const inMine = summary.itensMeus.some((item) => item.id === input.id)
                const inTeam = summary.itensEquipe.some((item) => item.id === input.id)
                return {
                    ...summary,
                    meus: inMine ? Math.max(0, summary.meus - 1) : summary.meus,
                    equipe: summary.equipe !== null && inTeam ? Math.max(0, summary.equipe - 1) : summary.equipe,
                    itensMeus: withoutAlert(summary.itensMeus, input.id),
                    itensEquipe: withoutAlert(summary.itensEquipe, input.id),
                }
            })
            queryClient.setQueriesData<InfiniteData<AlertListDto>>({ queryKey: alertKeys.lists(slug) }, (list) => {
                if (!list?.pages.some((page) => page.itens.some((item) => item.id === input.id && item.status === "aberto"))) return list
                const destino = input.acao === "resolve" ? "resolvidos" : "ignorados"
                return {
                    ...list,
                    pages: list.pages.map((page) => ({
                        ...page,
                        itens: withoutAlert(page.itens, input.id),
                        contagem: { ...page.contagem, abertos: Math.max(0, page.contagem.abertos - 1), [destino]: page.contagem[destino] + 1 },
                    })),
                }
            })
            return { snapshots }
        },
        onError: (error, _input, context) => {
            for (const [key, data] of context?.snapshots ?? []) queryClient.setQueryData(key, data)
            toast.error(apiErrorMessage(error, ALERT_MESSAGES.closeFailed))
        },
        onSuccess: (_alert, input) => toast.success(input.acao === "resolve" ? ALERT_MESSAGES.resolved : ALERT_MESSAGES.ignored),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: alertKeys.all(slug) }),
    })
}

/**
 * "Ignorar os N filtrados" (#287): sem resposta otimista (quem decide o conjunto é o servidor, pelos filtros).
 * O erro fica com a tela (mensagem dentro do modal); o sucesso avisa por toast e refaz sino, menu e lista.
 */
export function useBulkIgnoreAlerts() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: BulkIgnoreAlertsInput) => unwrapApi((await api.post<ApiResponse<BulkIgnoreResultDto>>(`/${slug}/alerts/bulk-ignore`, input)).data),
        onSuccess: (result) => toast.success(result.restantes ? ALERT_MESSAGES.bulkLimit : bulkIgnoredMessage(result.ignorados)),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: alertKeys.all(slug) }),
    })
}

export function useAlertSettings(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: alertKeys.settings(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<AlertSettingsDto>>(`/${slug}/settings/alerts`)).data),
        enabled: Boolean(slug) && enabled,
    })
}

export function useSaveAlertSettings() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: AlertSettingsInput) => unwrapApi((await api.put<ApiResponse<AlertSettingsDto>>(`/${slug}/settings/alerts`, input)).data),
        onSuccess: (saved) => {
            queryClient.setQueryData(alertKeys.settings(slug), saved)
            void queryClient.invalidateQueries({ queryKey: alertKeys.all(slug) })
            toast.success(ALERT_MESSAGES.settingsSaved)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a configuração dos alertas.")),
    })
}
