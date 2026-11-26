"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api } from "@/lib/api"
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
 * otimista, com reversão e toast se o envio falhar. O turno roda solto no servidor (ZC-55): desmontar o chat só
 * solta a leitura, `attach` reconecta à resposta em andamento e só o "Parar" (`POST …/stop`) interrompe.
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

/**
 * Resultado da leitura do turno: `ok` = o stream terminou (com `turn-end`/`session` ou fechado por quem leu); `failed`
 * = o envio não foi aceito; `dropped` = a conexão caiu no meio, mas o turno segue no servidor (sem toast de erro:
 * o chat reconecta).
 */
export type TurnReadOutcome = "ok" | "failed" | "dropped"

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
    const turnSessionRef = useRef<string | null>(null)

    // Desmontar (fechar o chat, trocar de página) só solta a leitura: o turno continua no servidor.
    useEffect(() => () => controllerRef.current?.abort(), [])

    const run = useCallback(
        async (id: string, request: (signal: AbortSignal) => Promise<Response>, optimistic: AssistantMessageDto | null, options: { quiet?: boolean } = {}): Promise<TurnReadOutcome> => {
            const controller = new AbortController()
            controllerRef.current = controller
            turnSessionRef.current = id
            setRunning(true)
            setPendingUser(optimistic)
            let failedCode: string | null = null
            let streaming = false
            let finished = false
            try {
                const response = await request(controller.signal)
                const onAction = (action: HighlightAction) => ui?.showAgentHighlight(action, { minimizeChat: !embedded && isMobileViewport() })
                if (!response.ok || !response.body) {
                    const json = (await response.json().catch(() => null)) as { code?: string } | null
                    if (!options.quiet) failedCode = json?.code ?? (response.status === 403 ? "forbidden" : response.status === 404 ? "notFound" : "generic")
                    return "failed" satisfies TurnReadOutcome
                }
                streaming = true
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
                        if (line.type === "turn-end" || line.type === "session") finished = true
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
                    // A resposta acabou (`turn-end`/`session`): solta a leitura na hora, sem esperar o servidor fechar o stream
                    // (ele ainda gera o título). O turno roda solto, então cancelar o leitor não afeta o servidor.
                    if (finished) {
                        await reader.cancel().catch(() => undefined)
                        break
                    }
                }
                // Fechado sem `turn-end`/`session` (proxy, rede): o turno pode seguir no servidor.
                return (finished || controller.signal.aborted ? "ok" : "dropped") satisfies TurnReadOutcome
            } catch (error) {
                void error
                if (controller.signal.aborted) return "ok" satisfies TurnReadOutcome
                // A conexão caiu depois de o turno começar: não é falha (a resposta segue no servidor e o chat reconecta).
                if (streaming) return "dropped" satisfies TurnReadOutcome
                if (!options.quiet) failedCode = "network"
                return "failed" satisfies TurnReadOutcome
            } finally {
                if (controllerRef.current === controller) controllerRef.current = null
                turnSessionRef.current = null
                await queryClient.invalidateQueries({ queryKey: assistantKeys.session(id) })
                void queryClient.invalidateQueries({ queryKey: assistantKeys.sessions() })
                setLive(null)
                setPendingUser(null)
                setRunning(false)
                if (failedCode) toast.error(friendlyError(failedCode))
            }
        },
        [queryClient, ui, embedded],
    )

    const post = useCallback(
        (path: string, body: Record<string, unknown>) => (signal: AbortSignal) =>
            fetch(`/api${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, slug }), signal }),
        [slug],
    )

    const send = useCallback(
        async (text: string, targetId?: string) => {
            const id = targetId ?? sessionId
            if (!id || running) return false
            const optimistic = optimisticMessage(text)
            return (await run(id, post(`/assistant/sessions/${id}/messages`, { text, tela: currentScreenContext(guideRef.current), clientMessageId: optimistic.clientMessageId }), optimistic)) !== "failed"
        },
        [post, run, running, sessionId],
    )

    const decide = useCallback(
        async (actionId: string, decision: "confirm" | "cancel") => {
            if (!sessionId || running) return false
            return (await run(sessionId, post(`/assistant/actions/${actionId}`, { decision }), null)) !== "failed"
        },
        [post, run, running, sessionId],
    )

    /** Reconecta à resposta em andamento (estado acumulado + ao vivo). Sem turno, o stream fecha na hora. */
    const attach = useCallback(
        async (id: string): Promise<TurnReadOutcome> => {
            if (controllerRef.current) return "ok"
            return run(id, (signal) => fetch(`/api/assistant/sessions/${id}/stream`, { signal }), null, { quiet: true })
        },
        [run],
    )

    /** "Parar": único jeito de interromper. A leitura segue até o `turn-end` com o parcial gravado. */
    const stop = useCallback(() => {
        const id = turnSessionRef.current ?? sessionId
        if (!id) return
        api.post(`/assistant/sessions/${id}/stop`).catch(() => toast.error(friendlyError("generic")))
    }, [sessionId])

    return { live, pendingUser, running, send, decide, attach, stop }
}
