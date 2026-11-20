"use client"

import { useCallback, useState, useSyncExternalStore } from "react"

const TAB_CHANGE_EVENT = "integration-tab-change"
export const TAB_PARAM = "aba"

function subscribe(onChange: () => void) {
    window.addEventListener("popstate", onChange)
    window.addEventListener(TAB_CHANGE_EVENT, onChange)
    return () => {
        window.removeEventListener("popstate", onChange)
        window.removeEventListener(TAB_CHANGE_EVENT, onChange)
    }
}
const getSnapshot = () => window.location.search
const getServerSnapshot = () => ""

/** Aba pedida na URL, se visível; senão a padrão. */
export function parseUrlTab<T extends string>(search: string, visible: readonly T[], fallback: T): T {
    const value = new URLSearchParams(search).get(TAB_PARAM)
    return value && (visible as readonly string[]).includes(value) ? (value as T) : fallback
}

/** URL com a aba (a padrão é omitida), preservando os demais parâmetros e o hash. */
export function urlWithTabParam(location: { pathname: string; search: string; hash: string }, tab: string, fallback: string): string {
    const params = new URLSearchParams(location.search)
    if (tab === fallback) params.delete(TAB_PARAM)
    else params.set(TAB_PARAM, tab)
    const search = params.toString()
    return `${location.pathname}${search ? `?${search}` : ""}${location.hash}`
}

/**
 * Aba ativa com a URL como fonte única (`?aba=...`, padrão omitido, `history.replaceState`).
 * Trocar de aba com alterações não salvas pede "Descartar alterações?": `pendingTab` fica
 * preenchido até confirmar (`confirmDiscard`) ou cancelar (`cancelDiscard`).
 */
export function useUrlTab<T extends string>(visible: readonly T[], fallback: T, hasChanges: boolean, discard: () => void) {
    const search = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
    const tab = parseUrlTab(search, visible, fallback)
    const [pendingTab, setPendingTab] = useState<T | null>(null)

    const go = useCallback(
        (next: T) => {
            window.history.replaceState(window.history.state, "", urlWithTabParam(window.location, next, fallback))
            window.dispatchEvent(new Event(TAB_CHANGE_EVENT))
        },
        [fallback],
    )

    const requestTab = useCallback(
        (next: T) => {
            if (next === tab) return
            if (hasChanges) setPendingTab(next)
            else go(next)
        },
        [go, hasChanges, tab],
    )

    const confirmDiscard = useCallback(() => {
        if (!pendingTab) return
        discard()
        go(pendingTab)
        setPendingTab(null)
    }, [discard, go, pendingTab])

    return { tab, requestTab, pendingTab, confirmDiscard, cancelDiscard: () => setPendingTab(null) }
}
