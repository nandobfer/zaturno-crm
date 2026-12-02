import type { EmbeddedSignupFinishEvent } from "@/features/whatsapp/embedded-signup/types"

/**
 * Mensagens do Cadastro incorporado da Meta (`postMessage` da janela do fluxo, ZC-81) — módulo puro. Só aceita as
 * origens do Facebook e o tipo `WA_EMBEDDED_SIGNUP`; qualquer outra mensagem é ignorada (`null`).
 */

export const EMBEDDED_SIGNUP_ORIGINS = ["https://www.facebook.com", "https://web.facebook.com"] as const

/** `extras` do `FB.login`, literal da Meta (versão v4 do Cadastro incorporado). */
export const EMBEDDED_SIGNUP_EXTRAS = {
    version: "v4",
    setup: {
        business: {
            id: null,
            name: null,
            email: null,
            phone: { code: null, number: null },
            website: null,
            address: { streetAddress1: null, streetAddress2: null, city: null, state: null, zipPostal: null, country: null },
            timezone: null,
        },
        phone: { displayName: null, category: null, description: null },
        preVerifiedPhone: { ids: null },
        solutionID: null,
        whatsAppBusinessAccount: { ids: null },
    },
} as const

export type EmbeddedSignupMessage =
    | { kind: "finish"; evento: EmbeddedSignupFinishEvent; wabaId: string; phoneNumberId: string }
    | { kind: "finish_only_waba"; wabaId: string | null }
    | { kind: "cancel"; currentStep: string | null; errorMessage: string | null; errorId: string | null; sessionId: string | null }
    | { kind: "error"; errorMessage: string | null; errorId: string | null; sessionId: string | null }

const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : typeof value === "number" ? String(value) : null)

export function parseEmbeddedSignupMessage(event: Pick<MessageEvent, "origin" | "data">): EmbeddedSignupMessage | null {
    if (!(EMBEDDED_SIGNUP_ORIGINS as readonly string[]).includes(event.origin)) return null
    let data: unknown
    try {
        data = typeof event.data === "string" ? JSON.parse(event.data) : null
    } catch {
        return null
    }
    if (!data || typeof data !== "object") return null
    const message = data as { type?: unknown; event?: unknown; data?: unknown }
    if (message.type !== "WA_EMBEDDED_SIGNUP") return null
    const payload = (message.data && typeof message.data === "object" ? message.data : {}) as Record<string, unknown>
    const evento = str(message.event)
    const wabaId = str(payload.waba_id)
    const phoneNumberId = str(payload.phone_number_id)
    const errorMessage = str(payload.error_message)
    const errorId = str(payload.error_id)
    const sessionId = str(payload.session_id)
    if (evento === "FINISH" || evento === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING") {
        if (wabaId && phoneNumberId) return { kind: "finish", evento, wabaId, phoneNumberId }
        return { kind: "finish_only_waba", wabaId }
    }
    if (evento === "FINISH_ONLY_WABA") return { kind: "finish_only_waba", wabaId }
    if (evento === "CANCEL") {
        // A Meta manda `current_step` no abandono e `error_message` quando a pessoa relata um erro ao sair.
        return { kind: "cancel", currentStep: str(payload.current_step), errorMessage, errorId, sessionId }
    }
    if (evento === "ERROR") return { kind: "error", errorMessage, errorId, sessionId }
    return null
}
