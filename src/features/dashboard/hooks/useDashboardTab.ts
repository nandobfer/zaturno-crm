"use client"

import { useCallback, useEffect, useSyncExternalStore } from "react"
import type { DashboardTab } from "../schemas"
import { DASHBOARD_TAB_PARAM } from "../utils/legacy-agent-url"
import { DASHBOARD_TAB_STORAGE_KEY, initialTab } from "../utils/tabs"

const TAB_CHANGE_EVENT = "crm:dashboard-tab-change"

function subscribe(onChange: () => void): () => void {
    window.addEventListener("storage", onChange)
    window.addEventListener(TAB_CHANGE_EVENT, onChange)
    return () => {
        window.removeEventListener("storage", onChange)
        window.removeEventListener(TAB_CHANGE_EVENT, onChange)
    }
}

/** Só usado quando o navegador bloqueia o `localStorage` (modo privado). */
let memoryTab: string | null = null

function readRemembered(): string | null {
    try {
        return window.localStorage.getItem(DASHBOARD_TAB_STORAGE_KEY)
    } catch {
        return memoryTab
    }
}

/**
 * Aba ativa do dashboard, lembrada entre sessões no `localStorage` (FR-070). Uma aba lembrada que
 * o cargo não permite mais cai na primeira disponível. `?aba=` (ex.: endereço antigo do Agente
 * Vendedor) escolhe a aba uma vez, passa a ser a lembrada e sai da URL.
 */
export function useDashboardTab(tabs: readonly DashboardTab[]): [DashboardTab | null, (tab: DashboardTab) => void] {
    const remembered = useSyncExternalStore(subscribe, readRemembered, () => null)
    const active = initialTab(tabs, remembered)
    const select = useCallback((tab: DashboardTab) => {
        try {
            window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, tab)
        } catch {
            memoryTab = tab
        }
        window.dispatchEvent(new Event(TAB_CHANGE_EVENT))
    }, [])
    useEffect(() => {
        if (tabs.length === 0) return
        const url = new URL(window.location.href)
        const wanted = url.searchParams.get(DASHBOARD_TAB_PARAM)
        if (wanted === null) return
        url.searchParams.delete(DASHBOARD_TAB_PARAM)
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`)
        if ((tabs as readonly string[]).includes(wanted)) select(wanted as DashboardTab)
    }, [tabs, select])
    return [active, select]
}
