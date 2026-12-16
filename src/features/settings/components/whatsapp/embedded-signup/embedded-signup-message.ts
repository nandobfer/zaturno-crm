import { clip, DIAGNOSTIC_LIMITS, sanitizeDiagnosticText } from "@/features/whatsapp/embedded-signup/diagnostic"
import type { EmbeddedSignupFinishEvent } from "@/features/whatsapp/embedded-signup/types"

/**
 * Mensagens do Cadastro incorporado da Meta (`postMessage` da janela do fluxo, ZC-81) — módulo puro. Só aceita as
 * origens do Facebook e o tipo `WA_EMBEDDED_SIGNUP`; qualquer outra mensagem é ignorada (`null`).
 */

export const EMBEDDED_SIGNUP_ORIGINS = ["https://www.facebook.com", "https://web.facebook.com"] as const

/**
 * `extras` do `FB.login`, literal da Meta (versão v4 do Cadastro incorporado). Na v4 a coexistência com o app WhatsApp
 * Business só vale quando pedida: `featureType: "whatsapp_business_app_onboarding"` (Meta, "Onboard WhatsApp Business
 * app users", Step 2). Com ele, a Meta decide pelo número digitado: número do app → coexistência
 * (`FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING`), número novo → fluxo padrão (`FINISH`). `sessionInfoVersion` vem do
 * exemplo da Meta e é ignorado na v4 (sempre 3).
 */
export const EMBEDDED_SIGNUP_EXTRAS = {
    version: "v4",
    featureType: "whatsapp_business_app_onboarding",
    sessionInfoVersion: "3",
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

/** A coexistência foi pedida à Meta nesta tentativa (vai no registro dos encerramentos). */
export const EMBEDDED_SIGNUP_COEXISTENCE_REQUESTED: boolean = EMBEDDED_SIGNUP_EXTRAS.featureType === "whatsapp_business_app_onboarding"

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

/** Vínculo das mensagens da Meta com a tentativa em curso (montado pelo hook a cada `FB.login`). */
export interface AttemptBinding {
    /** Janela da Meta desta tentativa, capturada no `window.open` do SDK (`null` se não foi possível). */
    popup: object | null
    /** Janelas de tentativas encerradas. */
    stale: WeakSet<object>
    /** Houve tentativa encerrada cuja janela não foi identificada: mensagem de origem desconhecida pode ser dela. */
    ambiguous: boolean
}

/** A mensagem veio da janela (ou de um quadro dentro dela — ler `top` de outra origem é permitido pelo navegador)? */
function isFrom(source: MessageEventSource | null, windows: (candidate: object) => boolean): boolean {
    if (!source) return false
    if (windows(source)) return true
    try {
        const top = "top" in source ? (source as Window).top : null
        return !!top && windows(top)
    } catch {
        return false
    }
}

/**
 * A mensagem pode alimentar a tentativa atual (aviso e registro)? Com a janela da tentativa conhecida, só a que vem
 * dela. Sem ela, nunca a de uma janela encerrada e, se já houve tentativa encerrada sem janela identificada, nenhuma de
 * origem desconhecida (poderia ser a mensagem atrasada daquela tentativa).
 */
export function belongsToAttempt(source: MessageEventSource | null, binding: AttemptBinding): boolean {
    if (binding.popup) {
        const popup = binding.popup
        return isFrom(source, (candidate) => candidate === popup)
    }
    if (isFrom(source, (candidate) => binding.stale.has(candidate))) return false
    return !binding.ambiguous
}

export const NO_EVENT_MESSAGE = "A janela da Meta foi encerrada sem concluir e a Meta não informou o motivo. Nada foi conectado."
export const FINISH_WITHOUT_CODE_MESSAGE = "A Meta concluiu o cadastro, mas não devolveu a autorização. Nada foi conectado. Tente de novo."

/**
 * Aviso de uma tentativa encerrada sem `code`. Sem mensagem da Meta, não culpa a pessoa (a Meta não disse o motivo);
 * `sessaoMeta` é o ID da sessão da Meta, mostrado para o suporte.
 */
export function embeddedSignupEndMessage(info: EmbeddedSignupMessage | null): { mensagem: string; sessaoMeta: string | null } {
    if (info?.kind === "error") {
        return { mensagem: `A Meta informou um erro no cadastro${info.errorMessage ? `: ${info.errorMessage}` : "."} Tente de novo.`, sessaoMeta: info.sessionId }
    }
    if (info?.kind === "cancel") {
        if (info.errorMessage && info.currentStep) {
            return { mensagem: `O cadastro foi interrompido na etapa "${info.currentStep}": ${info.errorMessage}. Tente de novo.`, sessaoMeta: info.sessionId }
        }
        if (info.errorMessage) return { mensagem: `O cadastro foi interrompido: ${info.errorMessage}. Tente de novo.`, sessaoMeta: info.sessionId }
        if (info.currentStep) return { mensagem: `Você saiu do cadastro da Meta na etapa "${info.currentStep}". Nada foi conectado.`, sessaoMeta: info.sessionId }
        return { mensagem: NO_EVENT_MESSAGE, sessaoMeta: info.sessionId }
    }
    if (info?.kind === "finish" || info?.kind === "finish_only_waba") return { mensagem: FINISH_WITHOUT_CODE_MESSAGE, sessaoMeta: null }
    return { mensagem: NO_EVENT_MESSAGE, sessaoMeta: null }
}

export type EmbeddedSignupReportEvent = "CANCEL" | "ERROR" | "SEM_EVENTO" | "CONCLUIDO_SEM_CODE"

export interface EmbeddedSignupReport {
    evento: EmbeddedSignupReportEvent
    currentStep: string | null
    errorId: string | null
    errorMessage: string | null
    sessionId: string | null
    coexistenciaPedida: boolean
    tardio: boolean
    ocorridoEm: string
}

const limit = (value: string | null, max: number) => (value ? clip(value, max) : null)

/**
 * Corpo do registro de uma tentativa encerrada sem `code` — só o que a Meta informa; nunca code, token nem PIN. O texto
 * livre da Meta sai sem segredos e todo campo vem cortado no limite da rota (texto comprido não derruba o registro).
 */
export function embeddedSignupReport(info: EmbeddedSignupMessage | null, options: { tardio: boolean; ocorridoEm: Date }): EmbeddedSignupReport {
    const base = { currentStep: null, errorId: null, errorMessage: null, sessionId: null, coexistenciaPedida: EMBEDDED_SIGNUP_COEXISTENCE_REQUESTED, tardio: options.tardio, ocorridoEm: options.ocorridoEm.toISOString() }
    if (info?.kind !== "cancel" && info?.kind !== "error") return { ...base, evento: info ? "CONCLUIDO_SEM_CODE" : "SEM_EVENTO" }
    const meta = {
        errorId: limit(info.errorId, DIAGNOSTIC_LIMITS.errorId),
        errorMessage: sanitizeDiagnosticText(info.errorMessage),
        sessionId: limit(info.sessionId, DIAGNOSTIC_LIMITS.sessionId),
    }
    if (info.kind === "cancel") return { ...base, ...meta, evento: "CANCEL", currentStep: limit(info.currentStep, DIAGNOSTIC_LIMITS.currentStep) }
    return { ...base, ...meta, evento: "ERROR" }
}
