"use client"

import { createContext, useContext, type ReactNode } from "react"

const SidebarPreferenceContext = createContext(false)

/** Leva ao menu a escolha guardada (recolhido ou não), lida do cookie pelo layout raiz. */
export function SidebarPreferenceProvider({ collapsed, children }: { collapsed: boolean; children: ReactNode }) {
    return <SidebarPreferenceContext.Provider value={collapsed}>{children}</SidebarPreferenceContext.Provider>
}

export function useStoredSidebarCollapsed(): boolean {
    return useContext(SidebarPreferenceContext)
}
