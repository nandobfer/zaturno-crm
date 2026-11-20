"use client"

import { useCallback, useSyncExternalStore } from "react"
import { applyThemeMode, defaultThemeMode, storeThemeMode, type ThemeMode } from "@/lib/zaturno/theme-mode"
import { AVAILABLE_THEME_MODES, resolveThemeMode } from "@/lib/theme/preference"

const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
}
const read = (): ThemeMode => resolveThemeMode(document.documentElement.dataset.themeMode)

/**
 * Tema da pessoa (#186/#188): o servidor já aplicou o guardado no `<html>` (cookie `sp-theme-mode`); aqui só
 * se lê e troca. A troca vale na hora (atributos do `<html>`) e fica guardada neste navegador.
 */
export function useThemeMode() {
    const mode = useSyncExternalStore(subscribe, read, () => defaultThemeMode)
    const setMode = useCallback((next: ThemeMode) => {
        applyThemeMode(next)
        storeThemeMode(next)
        listeners.forEach((listener) => listener())
    }, [])
    return { mode, setMode, modes: AVAILABLE_THEME_MODES }
}
