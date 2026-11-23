import { GUIDE_CHANNEL_NAME, GUIDE_PREVIEW_STORAGE_PREFIX, GUIDE_SELECTION_STORAGE_PREFIX } from "../constants"
import type { GuideContent } from "../schemas"

/**
 * Ponte entre a aba do editor e a aba da tela (ZC-24): o modo de seleção e a prévia abrem a tela real numa aba nova,
 * com um nonce na URL; o pedido vai pelo `localStorage` e o resultado volta pelo `BroadcastChannel` (com o evento
 * `storage` como reserva). Nada passa pelo servidor.
 */

export interface SelectionRequest {
    rota: string
    passo: string
    alvos: string[]
}

export interface SelectionResult {
    type: "selection"
    nonce: string
    alvos: string[]
}

const resultKey = (nonce: string) => `${GUIDE_SELECTION_STORAGE_PREFIX}${nonce}:resultado`

export const newNonce = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`)

export function storeSelectionRequest(nonce: string, request: SelectionRequest): void {
    window.localStorage.setItem(`${GUIDE_SELECTION_STORAGE_PREFIX}${nonce}`, JSON.stringify(request))
}

export function readSelectionRequest(nonce: string): SelectionRequest | null {
    try {
        const raw = window.localStorage.getItem(`${GUIDE_SELECTION_STORAGE_PREFIX}${nonce}`)
        const value = raw ? (JSON.parse(raw) as Partial<SelectionRequest>) : null
        if (!value || typeof value.rota !== "string" || !Array.isArray(value.alvos)) return null
        return { rota: value.rota, passo: String(value.passo ?? ""), alvos: value.alvos.map(String) }
    } catch {
        return null
    }
}

export function sendSelectionResult(nonce: string, alvos: string[]): void {
    const message: SelectionResult = { type: "selection", nonce, alvos }
    window.localStorage.setItem(resultKey(nonce), JSON.stringify(message))
    if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel(GUIDE_CHANNEL_NAME)
        channel.postMessage(message)
        channel.close()
    }
}

/** Escuta o resultado da seleção de um nonce; devolve a função que para de escutar. */
export function listenSelectionResult(nonce: string, onResult: (alvos: string[]) => void): () => void {
    const handle = (value: unknown) => {
        const message = value as Partial<SelectionResult> | null
        if (message?.type !== "selection" || message.nonce !== nonce || !Array.isArray(message.alvos)) return
        window.localStorage.removeItem(resultKey(nonce))
        window.localStorage.removeItem(`${GUIDE_SELECTION_STORAGE_PREFIX}${nonce}`)
        onResult(message.alvos.map(String))
    }
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(GUIDE_CHANNEL_NAME) : null
    const onMessage = (event: MessageEvent) => handle(event.data)
    channel?.addEventListener("message", onMessage)
    const onStorage = (event: StorageEvent) => {
        if (event.key !== resultKey(nonce) || !event.newValue) return
        try {
            handle(JSON.parse(event.newValue))
        } catch {
            // valor inválido: ignorado
        }
    }
    window.addEventListener("storage", onStorage)
    return () => {
        channel?.removeEventListener("message", onMessage)
        channel?.close()
        window.removeEventListener("storage", onStorage)
    }
}

export function storePreview(nonce: string, rota: string, conteudo: GuideContent): void {
    window.localStorage.setItem(`${GUIDE_PREVIEW_STORAGE_PREFIX}${nonce}`, JSON.stringify({ rota, conteudo }))
}
