"use client"

import { useEffect, useState } from "react"
import { useStoredPreference } from "@/hooks/useStoredPreference"
import { ASSISTANT_FAB_STORAGE_KEY } from "../constants"
import { clampFabPosition, DEFAULT_FAB_POSITION, parseFabPosition, serializeFabPosition, type FabPosition } from "../fab-position"

const viewportOf = () => ({ width: window.innerWidth, height: window.innerHeight })

/** Posição do FAB neste navegador, limitada à janela (também quando a janela muda de tamanho). */
export function useFabPosition(): [FabPosition, (next: FabPosition) => void] {
    const [stored, save] = useStoredPreference<FabPosition>(ASSISTANT_FAB_STORAGE_KEY, DEFAULT_FAB_POSITION, parseFabPosition, serializeFabPosition)
    const [viewport, setViewport] = useState<{ width: number; height: number } | null>(null)
    useEffect(() => {
        const update = () => setViewport(viewportOf())
        update()
        window.addEventListener("resize", update)
        return () => window.removeEventListener("resize", update)
    }, [])
    const position = viewport ? clampFabPosition(stored, viewport) : stored
    return [position, (next) => save(clampFabPosition(next, viewportOf()))]
}
