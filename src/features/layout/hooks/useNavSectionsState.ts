"use client"

import { useCallback, useEffect, useRef, useState } from "react"

/** Chave das seções recolhidas de cada parte do sistema (#188): lembradas por área. */
export const closedSectionsKey = (scope: "company" | "hub" | "admin" | "learning") => `crm-sidebar-closed-sections-${scope}`

function readClosed(storageKey: string): string[] {
    try {
        const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]")
        return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []
    } catch {
        return []
    }
}

/**
 * Seções do menu abertas/fechadas (todas abertas por padrão), salvas no navegador por parte do sistema
 * (empresa — vale em todas —, hub e administração). Storage indisponível só deixa de lembrar a escolha.
 *
 * `activeSectionId`: seção da página atual — abre ao navegar para ela (o item ativo nunca fica
 * escondido), sem alterar a preferência salva.
 */
export function useNavSectionsState(activeSectionId: string | undefined, storageKey: string) {
    const [closed, setClosed] = useState<string[]>([])
    const activeRef = useRef(activeSectionId)

    useEffect(() => {
        activeRef.current = activeSectionId
        if (activeSectionId) queueMicrotask(() => setClosed((current) => current.filter((id) => id !== activeSectionId)))
    }, [activeSectionId])

    useEffect(() => {
        queueMicrotask(() => setClosed(readClosed(storageKey).filter((id) => id !== activeRef.current)))
    }, [storageKey])

    const toggle = useCallback((id: string) => {
        setClosed((current) => {
            const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
            try {
                window.localStorage.setItem(storageKey, JSON.stringify(next))
            } catch {
                // Preferência visual: sem storage, a escolha vale só nesta sessão.
            }
            return next
        })
    }, [storageKey])

    const isOpen = useCallback((id: string) => !closed.includes(id), [closed])

    return { isOpen, toggle }
}
