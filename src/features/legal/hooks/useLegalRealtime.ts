"use client"

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { LEGAL_PUBLISHED_EVENT } from "../constants"
import { legalKeys } from "./legal-keys"

/** Nova versão publicada por outra pessoa: o card da integração recarrega a vigente e o histórico. */
export function useLegalRealtime(enabled: boolean) {
    const queryClient = useQueryClient()
    useEffect(() => {
        if (!enabled || !isPusherClientAvailable()) return
        const name = integrationChannel("termos")
        const channel = acquireChannel(name)
        const refresh = () => void queryClient.invalidateQueries({ queryKey: legalKeys.all })
        channel.bind(LEGAL_PUBLISHED_EVENT, refresh)
        return () => {
            channel.unbind(LEGAL_PUBLISHED_EVENT, refresh)
            releaseChannel(name)
        }
    }, [enabled, queryClient])
}
