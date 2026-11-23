"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { applyLiveLine } from "../live-message"
import { friendlyError } from "../friendly"
import type { AssistantLiveMessage, AssistantMessageDto, AssistantSessionDetailDto, AssistantSessionDto, AssistantStreamLine } from "../types"
import { assistantKeys } from "./useAssistantSessions"
import { ASSISTANT_MOBILE_MAX } from "../constants"
import { useAssistantUi } from "../components/AssistantUiProvider"
import { visibleGuideIds } from "@/features/guides/highlight/resolve-target"
import type { GuideScreenContext, HighlightAction, ScreenContext } from "@/features/guides/types"

/**
 * Turno do chat do assistente: envia (ou decide uma confirmação) e lê o stream NDJSON da resposta (`fetch` com
 * leitor, como o `useOpexStream` do Agente Opex — o axios não lê stream no navegador). Mensagem da pessoa
 * otimista, com reversão e toast se o envio falhar; "Parar" corta a conexão e o servidor grava o parcial.
 */

export function splitLines(buffer: string): { lines: AssistantStreamLine[]; rest: string } {
    const chunks = buffer.split("\n")
    const rest = chunks.pop() ?? ""
    const lines: AssistantStreamLine[] = []
    for (const chunk of chunks) {
        if (!chunk.trim()) continue
        try {
            lines.push(JSON.parse(chunk) as AssistantStreamLine)
        } catch {
            // linha incompleta ou inválida: ignorada
        }
    }
    return { lines, rest }
}

/** Id do balão otimista (cumpre o regex do schema: 8-64 de `[A-Za-z0-9_-]`). */
export function newClientMessageId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID()
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

export function optimisticMessage(text: string, clientMessageId: string = newClientMessageId()): AssistantMessageDto {
    return { id: `optimistic-${clientMessageId}`, role: "user", kind: "message", text, clientMessageId, parts: [], status: "complete", errorCode: null, createdAt: new Date().toISOString() }
}

export interface AssistantTurnOptions {
    /** Guia e passo à vista (mensagem do rodapé do guia, ZC-24). */
    guide?: GuideScreenContext | null
    /** Chat dentro do painel do guia: o realce do agente não minimiza nada. */
    embedded?: boolean
}

/** Tela aberta no momento do envio: caminho, elementos destacáveis visíveis e o guia/passo (ZC-24). */
export function currentScreenContext(guide?: GuideScreenContext | null): ScreenContext | null {
    if (typeof window === "undefined") return null
    return { caminho: window.location.pathname, alvos: visibleGuideIds(), ...(guide ? { guia: guide } : {}) }
}

const isMobileViewport = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(`(max-width: ${ASSISTANT_MOBILE_MAX - 1}px)`).matches

export function useAssistantTurn(sessionId: string | null, slug: string | null, options: AssistantTurnOptions = {}) {
    const queryClient = useQueryClient()
    const ui = useAssistantUi()
    const guideRef = useRef(options.guide ?? null)
    useEffect(() => {
        guideRef.current = options.guide ?? null
    }, [options.guide])
    const embedded = Boolean(options.embedded)
    const [live, setLive] = useState<AssistantLiveMessage | null>(null)
    const [pendingUser, setPendingUser] = useState<AssistantMessageDto | null>(null)
    const [running, setRunning] = useState(false)
    const controllerRef = useRef<AbortController | null>(null)

    useEffect(() => () => controllerRef.current?.abort(), [])

    const run = useCallback(
        async (id: string, path: string, body: Record<string, unknown>, optimistic: AssistantMessageDto | null) => {
            const controller = new AbortController()
            controllerRef.current = controller
            setRunning(true)
            setPendingUser(optimistic)
            let failedCode: string | null = null
            try {
                const response = await fetch(`/api${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, slug }), signal: controller.signal })
                const onAction = (action: HighlightAction) => ui?.showAgentHighlight(action, { minimizeChat: !embedded && isMobileViewport() })
                if (!response.ok || !response.body) {
                    const json = (await response.json().catch(() => null)) as { code?: string } | null
                    failedCode = json?.code ?? (response.status === 403 ? "forbidden" : response.status === 404 ? "notFound" : "generic")
                    return false
                }
                const reader = response.body.getReader()
                const decoder = new TextDecoder()
                let buffer = ""
                let current: AssistantLiveMessage | null = null
                for (;;) {
                    const { value, done } = await reader.read()
                    if (done) break
                    const { lines, rest } = splitLines(buffer + decoder.decode(value, { stream: true }))
                    buffer = rest
                    for (const line of lines) {
                        if (line.type === "user-message") {
                            setPendingUser(null)
                            queryClient.setQueryData<AssistantSessionDetailDto>(assistantKeys.session(id), (detail) => (detail ? { ...detail, messages: [...detail.messages.filter((item) => item.id !== line.message.id), line.message] } : detail))
                            continue
                        }
                        if (line.type === "client-action") {
                            onAction(line.action)
                            continue
                        }
                        if (line.type === "session") {
                            const session: AssistantSessionDto = line.session
                            queryClient.setQueryData<AssistantSessionDto[]>(assistantKeys.sessions(), (list) => (list ? list.map((item) => (item.id === session.id ? session : item)) : list))
                            continue
                        }
                        current = applyLiveLine(current, line)
                        if (line.type !== "turn-end") setLive(current)
                    }
                }
                return true
            } catch (error) {
                if (controller.signal.aborted) return true
                failedCode = "network"
                void error
                return false
            } finally {
                controllerRef.current = null
                await queryClient.invalidateQueries({ queryKey: assistantKeys.session(id) })
                void queryClient.invalidateQueries({ queryKey: assistantKeys.sessions() })
                setLive(null)
                setPendingUser(null)
                setRunning(false)
                if (failedCode) toast.error(friendlyError(failedCode))
            }
        },
        [queryClient, slug, ui, embedded],
    )

    const send = useCallback(
        async (text: string, targetId?: string) => {
            const id = targetId ?? sessionId
            if (!id || running) return false
            const optimistic = optimisticMessage(text)
            return run(id, `/assistant/sessions/${id}/messages`, { text, tela: currentScreenContext(guideRef.current), clientMessageId: optimistic.clientMessageId }, optimistic)
        },
        [run, running, sessionId],
    )

    const decide = useCallback(
        async (actionId: string, decision: "confirm" | "cancel") => {
            if (!sessionId || running) return false
            return run(sessionId, `/assistant/actions/${actionId}`, { decision }, null)
        },
        [run, running, sessionId],
    )

    const stop = useCallback(() => controllerRef.current?.abort(), [])

    return { live, pendingUser, running, send, decide, stop }
}
