"use client"

import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { STORAGE_USAGE_RECORDED_EVENT } from "@/lib/storage/usage-events"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { StorageOccupancySummary, StorageUsageQuery, StorageUsageSummary } from "../usage"

export const storageKeys = {
    usage: () => ["storage", "usage"] as const,
    occupancy: () => ["storage", "occupancy"] as const,
}

/**
 * Consumo do storage no período. Com o Pusher configurado, o aviso de novo consumo (limitado no
 * servidor) recarrega o resumo, inclusive ao reassinar o canal (repõe eventos perdidos).
 */
export function useStorageUsage(query: StorageUsageQuery | null) {
    const queryClient = useQueryClient()

    useEffect(() => {
        if (!isPusherClientAvailable()) return
        const name = integrationChannel("storage_s3")
        const channel = acquireChannel(name)
        const refresh = () => void queryClient.invalidateQueries({ queryKey: storageKeys.usage() })
        channel.bind(STORAGE_USAGE_RECORDED_EVENT, refresh)
        channel.bind("pusher:subscription_succeeded", refresh)
        return () => {
            channel.unbind(STORAGE_USAGE_RECORDED_EVENT, refresh)
            channel.unbind("pusher:subscription_succeeded", refresh)
            releaseChannel(name)
        }
    }, [queryClient])

    return useQuery({
        queryKey: [...storageKeys.usage(), query],
        queryFn: async () => unwrapApi((await api.get<ApiResponse<StorageUsageSummary>>("/storage/usage", { params: query })).data),
        enabled: query !== null,
        placeholderData: (previous) => previous,
        retry: false,
    })
}

/** Espaço ocupado agora (listagem do bucket, cara): fica em cache por 5 minutos; "Recalcular" refaz. */
export function useStorageOccupancy() {
    return useQuery({
        queryKey: storageKeys.occupancy(),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<StorageOccupancySummary>>("/storage/occupancy")).data),
        staleTime: 5 * 60_000,
        retry: false,
    })
}
