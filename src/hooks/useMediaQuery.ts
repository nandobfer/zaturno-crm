"use client"

import { useCallback, useSyncExternalStore } from "react"

/**
 * `true`/`false` conforme a media query no navegador; `null` no servidor e na hidratação, quando a
 * largura ainda é desconhecida (quem decide o layout espera em vez de piscar o formato errado).
 */
export function useMediaQuery(query: string): boolean | null {
    const subscribe = useCallback(
        (onChange: () => void) => {
            if (typeof window.matchMedia !== "function") return () => {}
            const list = window.matchMedia(query)
            list.addEventListener("change", onChange)
            return () => list.removeEventListener("change", onChange)
        },
        [query],
    )
    return useSyncExternalStore(
        subscribe,
        () => (typeof window.matchMedia === "function" ? window.matchMedia(query).matches : false),
        () => null,
    )
}
