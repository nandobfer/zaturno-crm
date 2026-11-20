"use client"

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { LEARNING_CATALOG_CHANNEL } from "@/lib/pusher/channel-names"
import { LEARNING_CATALOG_UPDATED_EVENT } from "../constants"
import { studentKeys } from "./learning-keys"

/**
 * Tempo real da área dos alunos: o servidor avisa (`private-learning-catalog`, só `{ tipo, cursoId? }`) depois de
 * publicar, arquivar, mudar acesso etc., e a tela refaz as consultas. Ao (re)assinar o canal refaz de novo para
 * repor o que se perdeu. O progresso nunca trafega no canal.
 */
export function useStudentRealtime() {
    const queryClient = useQueryClient()

    useEffect(() => {
        if (!isPusherClientAvailable()) return
        const channel = acquireChannel(LEARNING_CATALOG_CHANNEL)
        const refresh = () => void queryClient.invalidateQueries({ queryKey: studentKeys.all })
        channel.bind(LEARNING_CATALOG_UPDATED_EVENT, refresh)
        channel.bind("pusher:subscription_succeeded", refresh)
        return () => {
            channel.unbind(LEARNING_CATALOG_UPDATED_EVENT, refresh)
            channel.unbind("pusher:subscription_succeeded", refresh)
            releaseChannel(LEARNING_CATALOG_CHANNEL)
        }
    }, [queryClient])
}
