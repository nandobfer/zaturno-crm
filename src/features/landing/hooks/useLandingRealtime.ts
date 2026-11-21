"use client"

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { LANDING_PUBLISHED_EVENT } from "../constants"
import { landingKeys } from "./landing-keys"

/** Nova versão publicada por outra pessoa: o card da integração recarrega a vigente e o histórico. */
export function useLandingRealtime(enabled: boolean) {
    const queryClient = useQueryClient()
    useEffect(() => {
        if (!enabled || !isPusherClientAvailable()) return
        const name = integrationChannel("landing")
        const channel = acquireChannel(name)
        const refresh = () => void queryClient.invalidateQueries({ queryKey: landingKeys.all })
        channel.bind(LANDING_PUBLISHED_EVENT, refresh)
        return () => {
            channel.unbind(LANDING_PUBLISHED_EVENT, refresh)
            releaseChannel(name)
        }
    }, [enabled, queryClient])
}
