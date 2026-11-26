"use client"

import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from "react"

/** Proteção ativa da tela: decide se a ação de sair roda já ou depois do aviso. */
export interface NavigationGuard {
    request: (action: () => void) => void
    /** Tira a sentinela do histórico (se houver) e roda a ação, sem aviso: a ação já foi confirmada ou não sai da tela. */
    settle: (action: () => void) => void
}

interface NavigationGuardRegistry {
    register: (guard: NavigationGuard) => () => void
    navigate: (action: () => void) => void
    /** Reescreve a entrada atual do histórico (ex.: trocar de aba) sem deixar a sentinela da proteção embaixo dela. */
    settle: (action: () => void) => void
}

const fallback: NavigationGuardRegistry = { register: () => () => undefined, navigate: (action) => action(), settle: (action) => action() }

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
    const settle = useCallback((action: () => void) => {
        const active = guards.current[guards.current.length - 1]
        if (active) active.settle(action)
        else action()
    }, [])
    const value = useMemo(() => ({ register, navigate, settle }), [register, navigate, settle])
    return <NavigationGuardContext.Provider value={value}>{children}</NavigationGuardContext.Provider>
}

export function useNavigationGuardRegistry(): NavigationGuardRegistry {
    return useContext(NavigationGuardContext)
}
