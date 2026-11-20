"use client"

import { useCallback, useEffect, useState } from "react"
import type { NavAreaDef } from "../types"

/**
 * Área do menu (#188): a da página aberta; fora do menu, a escolhida por último neste navegador; senão, a
 * primeira visível. Escolher uma área só troca o que o menu mostra (não navega). Ao abrir outra página, volta
 * a valer a área dela.
 */
export function useNavArea(areas: readonly NavAreaDef[], areaOfPage: string | undefined, storageKey: string) {
    const [picked, setPicked] = useState<string | null>(null)
    const [lastPage, setLastPage] = useState(areaOfPage)
    if (lastPage !== areaOfPage) {
        setLastPage(areaOfPage)
        setPicked(null)
    }
    const [remembered, setRemembered] = useState<string | null>(null)
    useEffect(() => {
        try {
            const value = window.localStorage.getItem(storageKey)
            queueMicrotask(() => setRemembered(value))
        } catch {
            // Sem armazenamento: vale a primeira área.
        }
    }, [storageKey])

    const ids = new Set(areas.map((area) => area.id))
    const valid = (id: string | null | undefined) => (id && ids.has(id) ? id : null)
    const active = valid(picked) ?? valid(areaOfPage) ?? valid(remembered) ?? areas[0]?.id ?? null

    const pick = useCallback(
        (id: string) => {
            setPicked(id)
            setRemembered(id)
            try {
                window.localStorage.setItem(storageKey, id)
            } catch {
                // Preferência visual: sem armazenamento, vale só nesta página.
            }
        },
        [storageKey],
    )

    return { active, pick }
}
