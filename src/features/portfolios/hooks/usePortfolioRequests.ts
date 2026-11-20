"use client"

import { useMemo } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { userChannel } from "@/lib/pusher/channel-names"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { PORTFOLIO_REQUEST_EVENT, PORTFOLIO_RETURN_WARNING_EVENT } from "../constants"
import type { RejectRequestInput, RequestClientInput, RequestMoreData } from "../schemas"
import type { MyRequestsDto, PendingDto, PortfolioRequestDto } from "../types"
import { returnWarningText } from "../utils/return-rule"
import { saleTrialWarningText } from "../utils/sale-trial"
import { portfoliosKeys } from "./usePortfolios"

/** Pedidos de carteira (issue #88): os do vendedor, criar, decidir e os avisos pessoais. */

export function useMyRequests(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: portfoliosKeys.requests(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<MyRequestsDto>>(`/${slug}/portfolio-requests`)).data),
        enabled: enabled && Boolean(slug),
    })
}

export function useRequestCities(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: portfoliosKeys.cities(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<string[]>>(`/${slug}/portfolio-requests/cities`)).data),
        enabled: enabled && Boolean(slug),
        staleTime: 60_000,
    })
}

function useRefreshRequests() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return () => {
        void queryClient.invalidateQueries({ queryKey: portfoliosKeys.all(slug) })
        void queryClient.invalidateQueries({ queryKey: ["clients", slug] })
    }
}

/** "Pedir mais clientes": o pedido entra na lista do painel na hora. */
export function useRequestMoreClients() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = useRefreshRequests()
    return useMutation({
        mutationFn: async (input: RequestMoreData) => unwrapApi((await api.post<ApiResponse<PortfolioRequestDto>>(`/${slug}/portfolio-requests/more`, input)).data),
        onSuccess: (pedido) => {
            queryClient.setQueryData<MyRequestsDto>(portfoliosKeys.requests(slug), (current) => ({ pedidos: [pedido, ...(current?.pedidos ?? [])], aguardandoMais: true }))
            toast.success("Pedido enviado ao gerente")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível enviar o pedido")),
        onSettled: refresh,
    })
}

/** "Pedir para minha carteira" um cliente específico. */
export function useRequestClient() {
    const slug = useCompanySlug()
    const refresh = useRefreshRequests()
    return useMutation({
        mutationFn: async (input: RequestClientInput) => unwrapApi((await api.post<ApiResponse<PortfolioRequestDto>>(`/${slug}/portfolio-requests`, input)).data),
        onSuccess: () => toast.success("Pedido enviado para aprovação do gerente"),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível enviar o pedido")),
        onSettled: refresh,
    })
}

/** Aprovar ou recusar: o pedido sai das Pendências na hora; em falha volta. */
export function useDecideRequest() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = useRefreshRequests()
    const key = portfoliosKeys.pending(slug)
    return useMutation({
        mutationFn: async ({ request, decisao, input }: { request: PortfolioRequestDto; decisao: "aprovar" | "recusar"; input?: RejectRequestInput }) =>
            unwrapApi((await api.post<ApiResponse<PortfolioRequestDto>>(`/${slug}/portfolio-requests/${request.id}/${decisao === "aprovar" ? "approve" : "reject"}`, input ?? {})).data),
        onMutate: async ({ request }) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<PendingDto>(key)
            queryClient.setQueryData<PendingDto>(key, (current) => (current ? { ...current, pedidos: current.pedidos.filter((item) => item.id !== request.id) } : current))
            return { previous }
        },
        onError: (error, _variables, context) => {
            queryClient.setQueryData(key, context?.previous)
            toast.error(apiErrorMessage(error, "Não foi possível decidir o pedido"))
        },
        onSuccess: (pedido, { decisao }) =>
            toast.success(decisao === "aprovar" ? `Pedido aprovado: ${pedido.clienteNome ?? "o cliente"} foi para ${pedido.solicitanteNome}` : `Pedido de ${pedido.solicitanteNome} recusado`),
        onSettled: refresh,
    })
}

/**
 * Avisos pessoais da carteira (canal `private-user-{id}`), em qualquer tela da empresa: pedido para um
 * cliente seu, decisão dos seus pedidos e "{cliente} volta ao Bolsão em {Y} dias sem contato".
 */
export function usePortfolioNotifications() {
    const slug = useCompanySlug()
    const router = useRouter()
    const refresh = useRefreshRequests()
    const { data: me } = useCurrentUser()
    const companyId = me?.empresas.find((item) => item.slug === slug)?.id ?? null
    const myId = me?._id ?? null
    const channels = useMemo(() => (myId ? [userChannel(myId)] : []), [myId])
    useCompanyRealtime(
        {
            [PORTFOLIO_REQUEST_EVENT]: (payload) => {
                if (payload.companyId !== companyId) return
                refresh()
                const cliente = typeof payload.clienteNome === "string" ? payload.clienteNome : "o cliente"
                const quem = typeof payload.solicitanteNome === "string" ? payload.solicitanteNome : "Um vendedor"
                const openPortfolio = { label: "Ver a carteira", onClick: () => router.push(`/${slug}/carteira`) }
                if (payload.acao === "criado") toast.info(`${quem} pediu ${cliente} para a carteira dele`)
                else if (payload.acao === "aprovado") toast.success(`Pedido aprovado: ${cliente} está na sua carteira`, { action: openPortfolio })
                else if (payload.acao === "recusado") toast.warning(payload.tipo === "cliente" ? `Seu pedido de ${cliente} foi recusado` : "Seu pedido de mais clientes foi recusado")
                else if (payload.acao === "atendido") {
                    const total = typeof payload.clientesRecebidos === "number" ? payload.clientesRecebidos : 0
                    toast.success(`Pedido atendido: ${total} ${total === 1 ? "cliente recebido" : "clientes recebidos"}`, { action: openPortfolio })
                }
            },
            [PORTFOLIO_RETURN_WARNING_EVENT]: (payload) => {
                if (payload.companyId !== companyId) return
                refresh()
                const total = typeof payload.total === "number" ? payload.total : 1
                const dias = typeof payload.dias === "number" ? payload.dias : 0
                const nome = typeof payload.clienteNome === "string" ? payload.clienteNome : "Um cliente"
                if (payload.motivo === "sem_venda") {
                    // Prazo para vender cliente do Bolsão (issue #245).
                    const text = total > 1 ? `${total} clientes voltam ao Bolsão em breve se não houver venda` : saleTrialWarningText(nome, dias)
                    toast.warning(text, { action: { label: "Ver", onClick: () => router.push(`/${slug}/carteira`) } })
                    return
                }
                const text = total > 1 ? `${total} clientes voltam ao Bolsão em breve sem contato` : returnWarningText(nome, dias)
                toast.warning(text, { action: { label: "Ver", onClick: () => router.push(`/${slug}/carteira?alerta=perto_bolsao`) } })
            },
        },
        channels,
    )
}
