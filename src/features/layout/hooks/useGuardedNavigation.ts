"use client"

import { useNavigationGuardRegistry } from "../components/NavigationGuardProvider"

/** `navigate(() => router.push(...))`: com alterações não salvas na tela, abre o aviso antes. */
export function useGuardedNavigation() {
    return { navigate: useNavigationGuardRegistry().navigate }
}
