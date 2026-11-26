import { ASSISTANT_STREAM_PING_MS } from "../constants"
import type { AssistantStreamLine } from "../types"

/**
 * Turnos do Agente Assistente em andamento NESTE processo (ZC-55). O turno roda solto, sem depender da conexão de quem
 * pediu: fechar o chat, recarregar a página ou perder a conexão só solta a assinatura. Quem se conecta no meio recebe
 * o estado acumulado (textos seguidos numa linha só) e depois as linhas novas. O realce na tela (`client-action`) vai
 * só para quem está conectado no momento: reabrir o chat não refaz o destaque. Só o "Parar" aborta o turno.
 */

type Subscriber = (line: AssistantStreamLine | null) => void

interface LiveTurn {
    controller: AbortController
    buffer: AssistantStreamLine[]
    subscribers: Set<Subscriber>
}

export interface TurnHandle {
    /** Sinal do "Parar" explícito (nunca da conexão). */
    signal: AbortSignal
    publish: (line: AssistantStreamLine) => void
    abort: () => void
    /** Fecha as assinaturas e remove o turno do hub (depois de gravar no banco). */
    finish: () => void
}

// No `globalThis`: as rotas do Next podem carregar cópias do módulo, e o hub precisa ser um só por processo.
const store = globalThis as typeof globalThis & { __zaturnoAssistantTurns?: Map<string, LiveTurn> }
const turns: Map<string, LiveTurn> = (store.__zaturnoAssistantTurns ??= new Map())

const encoder = new TextEncoder()
export const encodeLine = (line: AssistantStreamLine) => encoder.encode(`${JSON.stringify(line)}\n`)

function remember(buffer: AssistantStreamLine[], line: AssistantStreamLine) {
    if (line.type === "client-action" || line.type === "ping") return
    const last = buffer.at(-1)
    if (line.type === "text-delta" && last?.type === "text-delta") {
        buffer[buffer.length - 1] = { type: "text-delta", text: last.text + line.text }
        return
    }
    buffer.push(line)
}

export function registerTurn(sessionId: string): TurnHandle {
    const previous = turns.get(sessionId)
    if (previous) closeTurn(sessionId, previous)
    const turn: LiveTurn = { controller: new AbortController(), buffer: [], subscribers: new Set() }
    turns.set(sessionId, turn)
    return {
        signal: turn.controller.signal,
        publish: (line) => {
            remember(turn.buffer, line)
            for (const subscriber of [...turn.subscribers]) subscriber(line)
        },
        abort: () => turn.controller.abort(),
        finish: () => closeTurn(sessionId, turn),
    }
}

function closeTurn(sessionId: string, turn: LiveTurn) {
    for (const subscriber of [...turn.subscribers]) subscriber(null)
    turn.subscribers.clear()
    if (turns.get(sessionId) === turn) turns.delete(sessionId)
}

export const hasLiveTurn = (sessionId: string) => turns.has(sessionId)

/** "Parar" do turno deste processo. `false` = não há turno aqui. */
export function abortTurn(sessionId: string): boolean {
    const turn = turns.get(sessionId)
    if (!turn) return false
    turn.controller.abort()
    return true
}

/** Stream NDJSON que mantém a conexão viva com `ping` até `close`; cancelar (a pessoa saiu) só limpa o intervalo. */
export function pingingStream(start: (send: (line: AssistantStreamLine) => void, close: () => void) => (() => void) | void): ReadableStream<Uint8Array> {
    let cleanup: () => void = () => undefined
    return new ReadableStream<Uint8Array>({
        start: (controller) => {
            let closed = false
            let release: (() => void) | void = undefined
            const send = (line: AssistantStreamLine) => {
                if (closed) return
                try {
                    controller.enqueue(encodeLine(line))
                } catch {
                    // conexão já fechada: a assinatura cai no `cancel`
                }
            }
            const ping = setInterval(() => send({ type: "ping" }), ASSISTANT_STREAM_PING_MS)
            ping.unref?.()
            const close = () => {
                if (closed) return
                closed = true
                clearInterval(ping)
                release?.()
                try {
                    controller.close()
                } catch {
                    // já fechado
                }
            }
            cleanup = () => {
                closed = true
                clearInterval(ping)
                release?.()
            }
            release = start(send, close)
            if (closed) release?.()
        },
        cancel: () => cleanup(),
    })
}

/** Assinatura do turno deste processo: estado acumulado + linhas novas. `null` = não há turno aqui. */
export function subscribeTurn(sessionId: string): ReadableStream<Uint8Array> | null {
    const turn = turns.get(sessionId)
    if (!turn) return null
    return pingingStream((send, close) => {
        for (const line of turn.buffer) send(line)
        const subscriber: Subscriber = (line) => (line ? send(line) : close())
        turn.subscribers.add(subscriber)
        return () => turn.subscribers.delete(subscriber)
    })
}

/**
 * Disparo destacado do turno (único ponto): a tarefa roda solta do processo, fora do ciclo da requisição, e a falha
 * vai para `onError` (log + estado gravado), nunca como promessa sem `catch`.
 */
export function launchDetachedTurn(task: () => Promise<void>, onError: (error: unknown) => Promise<void> | void): void {
    void Promise.resolve()
        .then(task)
        .catch(async (error: unknown) => {
            try {
                await onError(error)
            } catch {
                // o próprio tratamento falhou: nada mais a fazer
            }
        })
}
