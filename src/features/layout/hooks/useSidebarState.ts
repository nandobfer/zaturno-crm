"use client"

import { useCallback, useEffect, useState } from "react"
import { BREAKPOINTS } from "@/lib/ui/breakpoints"
import { useStoredSidebarCollapsed } from "../components/SidebarPreferenceProvider"
import { isSidebarCollapsed, SIDEBAR_COLLAPSED_COOKIE } from "../sidebar-preference"

const readSidebarCookie = () => document.cookie.match(new RegExp(`(?:^|; )${SIDEBAR_COLLAPSED_COOKIE}=([^;]*)`))?.[1]

/**
 * Estado da sidebar: recolhida em trilho (desktop, guardada em cookie e lida no servidor, sem piscar) e
 * aberta como gaveta (mobile).
 * Em tela estreita o menu nunca expande em linha: vira gaveta sobre o conteúdo.
 *
 * `autoCollapse` (FR-043, ex.: atendimento): o menu recolhe ao entrar na página e a escolha
 * manual do usuário vale só até sair dela (não é persistida nem altera a preferência salva).
 */
export function useSidebarState(autoCollapse = false) {
    const stored = useStoredSidebarCollapsed()
    // No navegador vale o cookie de agora (a troca de área não refaz o layout raiz); no servidor, o lido por ele.
    const [collapsed, setCollapsed] = useState(() => (typeof document === "undefined" ? stored : isSidebarCollapsed(readSidebarCookie())))
    const [override, setOverride] = useState<boolean | null>(null)
    const [lastAutoCollapse, setLastAutoCollapse] = useState(autoCollapse)
    if (lastAutoCollapse !== autoCollapse) {
        // Troca de página: a escolha manual da página anterior deixa de valer.
        setLastAutoCollapse(autoCollapse)
        setOverride(null)
    }
    const [mobileOpen, setMobileOpen] = useState(false)
    const [isDesktop, setIsDesktop] = useState(true)

    useEffect(() => {
        const onResize = () => setIsDesktop(window.innerWidth >= BREAKPOINTS.desktop)
        onResize()
        window.addEventListener("resize", onResize)
        return () => window.removeEventListener("resize", onResize)
    }, [])

    const effective = autoCollapse ? (override ?? true) : collapsed

    const toggleCollapsed = useCallback(() => {
        if (autoCollapse) {
            setOverride((current) => !(current ?? true))
            return
        }
        setCollapsed((current) => {
            const next = !current
            document.cookie = `${SIDEBAR_COLLAPSED_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`
            return next
        })
    }, [autoCollapse])

    return {
        collapsed: isDesktop && effective,
        isDesktop,
        mobileOpen,
        toggleCollapsed,
        openMobile: useCallback(() => setMobileOpen(true), []),
        closeMobile: useCallback(() => setMobileOpen(false), []),
    }
}
