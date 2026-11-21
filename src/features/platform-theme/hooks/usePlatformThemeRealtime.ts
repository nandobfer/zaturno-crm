"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { PLATFORM_THEME_CHANNEL } from "@/lib/pusher/channel-names"
import { PLATFORM_THEME_UPDATED_EVENT } from "../constants"
import { platformThemeKeys } from "./platform-theme-keys"

/**
 * Tema da plataforma em tempo real (ZC-3): quando um admin salva a cor ou um arquivo de marca, o servidor avisa
 * em `private-platform-theme` e a tela recarrega o layout raiz (CSS do tema, logos e favicon), sem recarregar a
 * página. Só com sessão: a tela de entrada pega o tema novo ao abrir.
 */
export function usePlatformThemeRealtime(enabled: boolean) {
    const router = useRouter()
    const queryClient = useQueryClient()

    useEffect(() => {
        if (!enabled || !isPusherClientAvailable()) return
        const channel = acquireChannel(PLATFORM_THEME_CHANNEL)
        const refresh = () => {
            router.refresh()
            void queryClient.invalidateQueries({ queryKey: platformThemeKeys.all })
        }
        channel.bind(PLATFORM_THEME_UPDATED_EVENT, refresh)
        return () => {
            channel.unbind(PLATFORM_THEME_UPDATED_EVENT, refresh)
            releaseChannel(PLATFORM_THEME_CHANNEL)
        }
    }, [enabled, router, queryClient])
}
