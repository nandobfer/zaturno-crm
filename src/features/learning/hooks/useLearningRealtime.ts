"use client"

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { LEARNING_CHANNEL } from "@/lib/pusher/channel-names"
import { LEARNING_UPDATED_EVENT } from "../constants"
import { learningKeys } from "./learning-keys"

/**
 * Tempo real do painel de cursos: o servidor avisa (canal global `private-learning`) depois de cada
 * mutação e o painel refaz as consultas. Ao (re)assinar o canal, refaz de novo para repor o que se perdeu.
 */
export function useLearningRealtime() {
    const queryClient = useQueryClient()

    useEffect(() => {
        if (!isPusherClientAvailable()) return
        const channel = acquireChannel(LEARNING_CHANNEL)
        const refresh = () => void queryClient.invalidateQueries({ queryKey: learningKeys.all })
        channel.bind(LEARNING_UPDATED_EVENT, refresh)
        channel.bind("pusher:subscription_succeeded", refresh)
        return () => {
            channel.unbind(LEARNING_UPDATED_EVENT, refresh)
            channel.unbind("pusher:subscription_succeeded", refresh)
            releaseChannel(LEARNING_CHANNEL)
        }
    }, [queryClient])
}
