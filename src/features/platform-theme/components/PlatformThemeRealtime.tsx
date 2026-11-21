"use client"

import { usePlatformThemeRealtime } from "../hooks/usePlatformThemeRealtime"

/** Assina o aviso de mudança do Tema da plataforma (montado uma vez, no layout raiz). */
export function PlatformThemeRealtime({ enabled }: { enabled: boolean }) {
    usePlatformThemeRealtime(enabled)
    return null
}
