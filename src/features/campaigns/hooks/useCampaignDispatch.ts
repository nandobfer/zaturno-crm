"use client"

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { CampaignStatus } from "../constants"
import type { CampaignCostDto, CampaignDetailDto, CampaignListItemDto, CampaignRecipientPageDto } from "../types"
import type { DispatchAction } from "../utils/lifecycle"
import { campaignSituation } from "../utils/campaign-situation"
import { campaignKeys } from "./useCampaigns"

const SUCCESS: Record<DispatchAction, string> = {
    start: "Disparo antecipado: o envio começa agora, dentro da janela.",
    pause: "Disparo pausado. Nenhum envio novo começa até retomar.",
    resume: "Disparo retomado.",
    complete: "Envios concluídos. Os destinatários pendentes foram cancelados; a campanha segue até a data fim.",
    abort: "Campanha abortada. Os destinatários pendentes foram cancelados.",
}

/** Status mostrado na hora (resposta otimista); o definitivo vem do servidor. */
const OPTIMISTIC: Partial<Record<DispatchAction, CampaignStatus>> = { pause: "pausada", resume: "em_disparo", complete: "concluida", abort: "abortada" }

const ROUTE: Record<DispatchAction, string> = { start: "start", pause: "pause", resume: "resume", complete: "complete", abort: "abort" }

/** Ações de disparo com resposta otimista (status muda na hora) e reversão com aviso em caso de falha. */
export function useDispatchAction() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const listKey = [...campaignKeys.all(slug), "list"]
    return useMutation({
        mutationFn: async ({ id, action }: { id: string; action: DispatchAction }) =>
            unwrapApi((await api.post<ApiResponse<CampaignDetailDto>>(`/${slug}/campaigns/${id}/${ROUTE[action]}`, {})).data),
        onMutate: async ({ id, action }) => {
            const status = OPTIMISTIC[action]
            if (!status) return { lists: [], detail: undefined }
            await queryClient.cancelQueries({ queryKey: campaignKeys.all(slug) })
            const detail = queryClient.getQueryData<CampaignDetailDto>(campaignKeys.detail(slug, id))
            const lists = queryClient.getQueriesData<CampaignListItemDto[]>({ queryKey: listKey })
            if (detail) queryClient.setQueryData(campaignKeys.detail(slug, id), { ...detail, status: situationAfter(status, detail.periodo?.fim ?? null) })
            for (const [key, list] of lists) {
                if (list) queryClient.setQueryData(key, list.map((item) => (item.id === id ? { ...item, status: situationAfter(status, item.periodo?.fim ?? null) } : item)))
            }
            return { lists, detail }
        },
        onError: (error, { id }, context) => {
            if (context?.detail) queryClient.setQueryData(campaignKeys.detail(slug, id), context.detail)
            for (const [key, list] of context?.lists ?? []) queryClient.setQueryData(key, list)
            toast.error(apiErrorMessage(error, "Não foi possível concluir a ação de disparo."))
        },
        onSuccess: (campaign, { action }) => {
            queryClient.setQueryData(campaignKeys.detail(slug, campaign.id), campaign)
            toast.success(SUCCESS[action])
        },
        onSettled: (_data, error, { id }) => {
            void queryClient.invalidateQueries({ queryKey: listKey })
            // Recusa por estado (o motor pausou ou concluiu antes): a tela relê o detalhe.
            if (error) void queryClient.invalidateQueries({ queryKey: campaignKeys.detail(slug, id) })
        },
    })
}

/** Envios concluídos: a campanha segue "Ativa" até a data fim do período. */
const situationAfter = (status: CampaignStatus, periodoFim: string | null) => campaignSituation(status, periodoFim)

/** "Atualizar": relê o detalhe e os destinatários do disparo. */
export function useRefreshCampaign() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: campaignKeys.detail(slug, id) }),
                queryClient.invalidateQueries({ queryKey: [...campaignKeys.all(slug), "recipients", id] }),
            ])
            return id
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível atualizar o disparo.")),
    })
}

/** Destinatários do disparo, paginados. */
export function useCampaignRecipients(id: string, estados: string[], enabled: boolean) {
    const slug = useCompanySlug()
    const key = [...estados].sort().join(",")
    return useInfiniteQuery({
        queryKey: [...campaignKeys.all(slug), "recipients", id, key || "todos"],
        queryFn: async ({ pageParam }) =>
            unwrapApi((await api.get<ApiResponse<CampaignRecipientPageDto>>(`/${slug}/campaigns/${id}/recipients`, { params: { cursor: pageParam || undefined, estados: key || undefined } })).data),
        initialPageParam: "",
        getNextPageParam: (last) => last.proximo ?? undefined,
        enabled,
        retry: false,
    })
}

/** Custo real da campanha (Meta), sob demanda e sem cache entre telas. */
export function useCampaignCost(id: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: [...campaignKeys.all(slug), "cost", id],
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CampaignCostDto>>(`/${slug}/campaigns/${id}/cost`)).data),
        enabled,
        staleTime: 0,
        retry: false,
    })
}
