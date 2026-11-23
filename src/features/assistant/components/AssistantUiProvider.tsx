"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import type { HighlightAction } from "@/features/guides/types"

/**
 * Estado de interface do agente assistente compartilhado pelo FAB, pelo guia de primeiros passos e pelo realce
 * (ZC-24), montado no `AppShell`. Só o necessário: chat aberto, sessão a abrir, o realce pedido pelo agente e o
 * pedido de reabrir um guia vindo da lista de sessões. O realce do agente some ao trocar de rota ou ao fechar o chat
 * (exceto quando o próprio realce minimizou o chat no celular, para a tela aparecer).
 */

export interface GuideRequest {
    guideId: string
    rota: string
    nonce: number
}

interface AssistantUiValue {
    chatOpen: boolean
    setChatOpen: (open: boolean | ((current: boolean) => boolean)) => void
    /** Conversa a ativar quando o chat abrir (consumida pelo painel). */
    pendingSession: string | null
    openSession: (sessionId: string) => void
    consumePendingSession: () => string | null
    agentHighlight: HighlightAction | null
    /** O realce minimizou o chat (celular): a legenda oferece "Voltar à conversa". */
    minimizedForHighlight: boolean
    showAgentHighlight: (action: HighlightAction, options?: { minimizeChat?: boolean }) => void
    clearAgentHighlight: () => void
    returnToChat: () => void
    guideRequest: GuideRequest | null
    requestGuide: (guideId: string, rota: string) => void
}

const AssistantUiContext = createContext<AssistantUiValue | null>(null)

export function AssistantUiProvider({ children }: { children: ReactNode }) {
    const pathname = usePathname()
    const [chatOpen, setOpenState] = useState(false)
    const [pendingSession, setPendingSession] = useState<string | null>(null)
    // O realce guarda a rota em que nasceu: trocar de rota o desfaz (derivado, sem efeito).
    const [highlight, setHighlight] = useState<{ action: HighlightAction; path: string } | null>(null)
    const [minimizedState, setMinimized] = useState(false)
    const pathRef = useRef(pathname)
    useEffect(() => {
        pathRef.current = pathname
    }, [pathname])
    const setAgentHighlight = useCallback((action: HighlightAction | null) => setHighlight(action ? { action, path: pathRef.current } : null), [])
    const agentHighlight = highlight && highlight.path === pathname ? highlight.action : null
    const minimizedForHighlight = minimizedState && agentHighlight !== null
    const [guideRequest, setGuideRequest] = useState<GuideRequest | null>(null)
    const pendingRef = useRef<string | null>(null)
    const openRef = useRef(false)
    const setOpen = useCallback((value: boolean) => {
        openRef.current = value
        setOpenState(value)
    }, [])

    const setChatOpen = useCallback(
        (next: boolean | ((current: boolean) => boolean)) => {
            const value = typeof next === "function" ? next(openRef.current) : next
            if (openRef.current && !value) {
                // Fechar o chat desfaz o realce do agente.
                setAgentHighlight(null)
                setMinimized(false)
            }
            setOpen(value)
        },
        [setOpen, setAgentHighlight],
    )

    const openSession = useCallback(
        (sessionId: string) => {
            pendingRef.current = sessionId
            setPendingSession(sessionId)
            setOpen(true)
        },
        [setOpen],
    )

    const consumePendingSession = useCallback(() => {
        const value = pendingRef.current
        pendingRef.current = null
        setPendingSession(null)
        return value
    }, [])

    const showAgentHighlight = useCallback(
        (action: HighlightAction, options: { minimizeChat?: boolean } = {}) => {
            setAgentHighlight(action)
            if (options.minimizeChat) {
                setMinimized(true)
                setOpen(false)
            }
        },
        [setOpen, setAgentHighlight],
    )

    const clearAgentHighlight = useCallback(() => {
        setAgentHighlight(null)
        setMinimized(false)
    }, [setAgentHighlight])

    const returnToChat = useCallback(() => {
        setAgentHighlight(null)
        setMinimized(false)
        setOpen(true)
    }, [setOpen, setAgentHighlight])

    const requestGuide = useCallback(
        (guideId: string, rota: string) => {
            setGuideRequest({ guideId, rota, nonce: Date.now() })
            setOpen(false)
        },
        [setOpen],
    )

    const value = useMemo<AssistantUiValue>(
        () => ({ chatOpen, setChatOpen, pendingSession, openSession, consumePendingSession, agentHighlight, minimizedForHighlight, showAgentHighlight, clearAgentHighlight, returnToChat, guideRequest, requestGuide }),
        [chatOpen, setChatOpen, pendingSession, openSession, consumePendingSession, agentHighlight, minimizedForHighlight, showAgentHighlight, clearAgentHighlight, returnToChat, guideRequest, requestGuide],
    )
    return <AssistantUiContext.Provider value={value}>{children}</AssistantUiContext.Provider>
}

/** Estado compartilhado; `null` fora do `AssistantUiProvider` (ex.: testes de componente isolado). */
export function useAssistantUi(): AssistantUiValue | null {
    return useContext(AssistantUiContext)
}
