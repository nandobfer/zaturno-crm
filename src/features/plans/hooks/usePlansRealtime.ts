"use client"

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { PLANS_UPDATED_EVENT } from "../constants"
import { plansKeys } from "./plans-keys"

/** Planos salvos por outra pessoa: o card da integração recarrega a lista (a página inicial lê a cada acesso). */
export function usePlansRealtime(enabled: boolean) {
    const queryClient = useQueryClient()
    useEffect(() => {
        if (!enabled || !isPusherClientAvailable()) return
        const name = integrationChannel("planos")
        const channel = acquireChannel(name)
        const refresh = () => void queryClient.invalidateQueries({ queryKey: plansKeys.all })
        channel.bind(PLANS_UPDATED_EVENT, refresh)
        return () => {
            channel.unbind(PLANS_UPDATED_EVENT, refresh)
            releaseChannel(name)
        }
    }, [enabled, queryClient])
}
