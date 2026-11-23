"use client"

import { useEffect, useSyncExternalStore } from "react"
import { useTabRoute, type TabRoute } from "@/features/layout/tabs/useTabRoute"
import type { DashboardTab } from "../schemas"
import { DASHBOARD_TAB_PARAM, dashboardPath } from "../utils/legacy-agent-url"
import { DASHBOARD_TAB_STORAGE_KEY } from "../utils/tabs"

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

function remember(tab: DashboardTab) {
    try {
        window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, tab)
    } catch {
        memoryTab = tab
    }
    window.dispatchEvent(new Event(TAB_CHANGE_EVENT))
}

/**
 * Aba do dashboard pelo caminho (`/{empresa}/dashboard/<aba>`, ZC-27), com os filtros da URL valendo em todas as
 * abas. O caminho-base abre a última aba aberta (lembrada no `localStorage`) se o cargo ainda a permite, senão a
 * primeira; `?aba=` (endereço antigo, ex.: o do Agente Vendedor) redireciona para o caminho da aba.
 * `tabs` é `null` enquanto as permissões carregam.
 */
export function useDashboardTab(slug: string, tabs: readonly DashboardTab[] | null, requested: string | null): TabRoute<DashboardTab> {
    const remembered = useSyncExternalStore(subscribe, readRemembered, () => null)
    const route = useTabRoute<DashboardTab>(dashboardPath(slug), tabs, requested, { legacyParam: DASHBOARD_TAB_PARAM, keepQuery: true, preferred: remembered })
    const { active } = route
    useEffect(() => {
        if (active && active !== readRemembered()) remember(active)
    }, [active])
    return route
}
