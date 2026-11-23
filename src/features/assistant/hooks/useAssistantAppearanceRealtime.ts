"use client"

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ASSISTANT_APPEARANCE_CHANNEL } from "@/lib/pusher/channel-names"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { ASSISTANT_APPEARANCE_UPDATED_EVENT } from "../constants"
import { assistantKeys } from "./useAssistantSessions"

/**
 * Aparência do assistente alterada na integração (avatar das respostas): o FAB e o chat releem o status sem
 * recarregar a página. O canal é global e liberado para qualquer usuário autenticado — o payload é vazio e não
 * leva dado de empresa.
 */
export function useAssistantAppearanceRealtime() {
    const queryClient = useQueryClient()
    useEffect(() => {
        if (!isPusherClientAvailable()) return
        const channel = acquireChannel(ASSISTANT_APPEARANCE_CHANNEL)
        const onAppearance = () => void queryClient.invalidateQueries({ queryKey: assistantKeys.status() })
        channel.bind(ASSISTANT_APPEARANCE_UPDATED_EVENT, onAppearance)
        return () => {
            channel.unbind(ASSISTANT_APPEARANCE_UPDATED_EVENT, onAppearance)
            releaseChannel(ASSISTANT_APPEARANCE_CHANNEL)
        }
    }, [queryClient])
}
