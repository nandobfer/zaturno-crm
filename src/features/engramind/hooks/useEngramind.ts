"use client"

import { useEffect } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { ENGRAMIND_INTEGRATION_ID, ENGRAMIND_UPDATED_EVENT } from "../constants"
import type { BootstrapDto, EngramindConnectionDto } from "../types"

export const engramindKeys = { connection: ["engramind", "connection"] as const }

/** Estado da integração (configuração automática, saúde do contexto e pendências), ao vivo pelo Pusher. */
export function useEngramindConnection() {
    const queryClient = useQueryClient()
    const query = useQuery({
        queryKey: engramindKeys.connection,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<EngramindConnectionDto>>("/engramind/connection")).data),
    })
    useEffect(() => {
        if (!isPusherClientAvailable()) return
        const name = integrationChannel(ENGRAMIND_INTEGRATION_ID)
        const channel = acquireChannel(name)
        const onUpdate = () => void queryClient.invalidateQueries({ queryKey: engramindKeys.connection })
        channel.bind(ENGRAMIND_UPDATED_EVENT, onUpdate)
        return () => {
            channel.unbind(ENGRAMIND_UPDATED_EVENT, onUpdate)
            releaseChannel(name)
        }
    }, [queryClient])
    return query
}

export function useRunBootstrap() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<BootstrapDto>>("/engramind/connection/bootstrap")).data),
        onSuccess: (result) => {
            if (result.ok) toast.success("Configuração automática concluída")
            else toast.error("A configuração automática parou num passo. Confira o motivo na lista.")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível executar a configuração automática")),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: engramindKeys.connection }),
    })
}

export function useFlushPendingWrites() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<{ delivered: number; failed: number; remaining: number }>>("/engramind/pending-writes")).data),
        onSuccess: (result) => toast.success(`${result.delivered} entregue(s) · ${result.remaining} na fila`),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível entregar as pendências")),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: engramindKeys.connection }),
    })
}

export function useDiscardPendingWrite() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => {
            await api.delete(`/engramind/pending-writes/${encodeURIComponent(id)}`)
        },
        onSuccess: () => toast.success("Pendência descartada"),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível descartar a pendência")),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: engramindKeys.connection }),
    })
}
