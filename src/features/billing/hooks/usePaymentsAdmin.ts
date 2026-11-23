"use client"

import { useEffect } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import { integrationDebugChannel } from "@/lib/integrations/catalog"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { BILLING_EVENT_RECORDED_EVENT, PAYMENTS_STATUS_CHANGED_EVENT } from "../constants"
import type { BillingEventDto, PaymentsStatusDto, PlanProductsDto } from "../types"

/** Telas da integração Pagamentos e do bloco de produtos do card de Planos (ZC-23). */
export const paymentsKeys = {
    all: ["payments-admin"] as const,
    status: () => [...paymentsKeys.all, "status"] as const,
    events: () => [...paymentsKeys.all, "events"] as const,
    products: () => [...paymentsKeys.all, "products"] as const,
}

export function usePaymentsStatus(enabled = true) {
    return useQuery({
        queryKey: paymentsKeys.status(),
        enabled,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PaymentsStatusDto>>("/integrations/pagamentos/status")).data),
    })
}

export function useBillingEvents(enabled = true) {
    return useQuery({
        queryKey: paymentsKeys.events(),
        enabled,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<BillingEventDto[]>>("/integrations/pagamentos/events")).data),
    })
}

export function usePlanProducts(enabled = true) {
    return useQuery({
        queryKey: paymentsKeys.products(),
        enabled,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PlanProductsDto>>("/integrations/planos/products")).data),
    })
}

/** Eventos do webhook e mudanças de registro chegam pelo canal privado da integração. */
export function usePaymentsRealtime(enabled = true) {
    const queryClient = useQueryClient()
    useEffect(() => {
        if (!enabled || !isPusherClientAvailable()) return
        const name = integrationDebugChannel("pagamentos")
        const channel = acquireChannel(name)
        const refreshEvents = () => void queryClient.invalidateQueries({ queryKey: paymentsKeys.events() })
        const refreshStatus = () => void queryClient.invalidateQueries({ queryKey: paymentsKeys.status() })
        channel.bind(BILLING_EVENT_RECORDED_EVENT, refreshEvents)
        channel.bind(PAYMENTS_STATUS_CHANGED_EVENT, refreshStatus)
        // Ao reconectar, refaz as consultas (nada se perde).
        channel.bind("pusher:subscription_succeeded", refreshEvents)
        return () => {
            channel.unbind(BILLING_EVENT_RECORDED_EVENT, refreshEvents)
            channel.unbind(PAYMENTS_STATUS_CHANGED_EVENT, refreshStatus)
            channel.unbind("pusher:subscription_succeeded", refreshEvents)
            releaseChannel(name)
        }
    }, [enabled, queryClient])
}

export function useRegisterWebhook() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<{ webhookUrl: string; avisoRemocao: string | null }>>("/integrations/pagamentos/webhook-register")).data),
        onSuccess: (data) => {
            if (data.avisoRemocao) toast.warning(data.avisoRemocao)
            else toast.success("Webhook registrado")
            void queryClient.invalidateQueries({ queryKey: paymentsKeys.all })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível registrar o webhook")),
    })
}

export function useReprocessEvent() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => unwrapApi((await api.post<ApiResponse<{ resultado: string; motivo: string | null }>>(`/integrations/pagamentos/events/${id}/reprocess`)).data),
        onSuccess: (data) => {
            if (data.resultado === "falha") toast.error(data.motivo ?? "O evento falhou de novo")
            else toast.success("Evento reprocessado")
            void queryClient.invalidateQueries({ queryKey: paymentsKeys.events() })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível reprocessar o evento")),
    })
}

export function useSyncProducts() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<{ criados: number; arquivados: number; falhas: { motivo: string }[] }>>("/integrations/planos/products/sync")).data),
        onSuccess: (data) => {
            if (data.falhas.length > 0) toast.error(`${data.falhas.length} produto(s) com falha: ${data.falhas[0]!.motivo}`)
            else toast.success(`Produtos sincronizados (${data.criados} criado(s), ${data.arquivados} arquivado(s))`)
            void queryClient.invalidateQueries({ queryKey: paymentsKeys.products() })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível sincronizar os produtos")),
    })
}
