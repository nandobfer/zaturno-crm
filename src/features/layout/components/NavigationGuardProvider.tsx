"use client"

import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from "react"

/** Proteção ativa da tela: decide se a ação de sair roda já ou depois do aviso. */
export interface NavigationGuard {
    request: (action: () => void) => void
}

interface NavigationGuardRegistry {
    register: (guard: NavigationGuard) => () => void
    navigate: (action: () => void) => void
}

const fallback: NavigationGuardRegistry = { register: () => () => undefined, navigate: (action) => action() }

const NavigationGuardContext = createContext<NavigationGuardRegistry>(fallback)

/**
 * Registro da proteção de alterações não salvas da tela aberta (uma por vez; vale a última).
 * Navegações por código (ex.: troca de empresa) passam por `useGuardedNavigation().navigate`.
 */
export function NavigationGuardProvider({ children }: { children: ReactNode }) {
    const guards = useRef<NavigationGuard[]>([])
    const register = useCallback((guard: NavigationGuard) => {
        guards.current.push(guard)
        return () => {
            guards.current = guards.current.filter((item) => item !== guard)
        }
    }, [])
    const navigate = useCallback((action: () => void) => {
        const active = guards.current[guards.current.length - 1]
        if (active) active.request(action)
        else action()
    }, [])
    const value = useMemo(() => ({ register, navigate }), [register, navigate])
    return <NavigationGuardContext.Provider value={value}>{children}</NavigationGuardContext.Provider>
}

export function useNavigationGuardRegistry(): NavigationGuardRegistry {
    return useContext(NavigationGuardContext)
}
