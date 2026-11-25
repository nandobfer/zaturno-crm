/**
 * O que o motor de disparo faz com um envio recusado (função pura), com a tabela de erros da Meta
 * do orquestrador antigo:
 * - `pause`: problema da conta/número/template — a campanha pausa sozinha com o motivo, sem gastar
 *   tentativa do destinatário (a chave é descartada: ao retomar, envia de novo);
 * - `throttle`: a Meta (ou o número) está segurando a vazão, ou fora do ar sem nenhum envio bom no
 *   mesmo ciclo — para a campanha neste ciclo, sem gastar tentativa;
 * - `retry`: falha repetível do destinatário — conta tentativa e espera (exponencial) até o teto;
 * - `fail`: definitiva para o destinatário.
 */

export const MAX_SEND_ATTEMPTS = 5
const RETRY_BASE_MS = 60_000
const RETRY_MAX_MS = 30 * 60_000

/** Limite de vazão do número/app (não do destinatário): segura a campanha inteira. */
const NUMBER_THROTTLE_META_CODES = new Set([4, 17, 32, 613, 80007, 130429, 131048])
const TEMPLATE_PAUSE: ReadonlyMap<number, string> = new Map([
    [132015, "TEMPLATE_PAUSED"],
    [132016, "TEMPLATE_DISABLED"],
    [132001, "TEMPLATE_DISABLED"],
])

export interface SendFailureInput {
    errorCode: string
    errorMessage: string
    retryable: boolean
    metaCode: number | null
    /** Tentativas já gastas por este destinatário ANTES desta. */
    tentativas: number
    /** Outro destinatário foi enviado neste ciclo (prova que a Meta está no ar). */
    sentInCycle: boolean
}

export type FailureDecision =
    | { kind: "pause"; motivo: string; mensagem: string }
    | { kind: "throttle"; motivo: string }
    | { kind: "retry"; tentativas: number; proximaEm: number }
    | { kind: "fail"; tentativas: number }

export const retryDelayMs = (tentativas: number) => Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, tentativas - 1))

export function decideSendFailure(input: SendFailureInput, now = Date.now()): FailureDecision {
    const { errorCode, metaCode } = input
    if (errorCode === "ACCOUNT_RESTRICTED") return { kind: "pause", motivo: "ACCOUNT_RESTRICTED", mensagem: input.errorMessage }
    if (errorCode === "PAYMENT_REQUIRED") return { kind: "pause", motivo: "PAYMENT_REQUIRED", mensagem: input.errorMessage }
    if (errorCode === "CREDENTIALS_INVALID") return { kind: "pause", motivo: "SENDER_UNAVAILABLE", mensagem: input.errorMessage }
    // Limites de gasto com WhatsApp (ZC-45): pausa automática, retomada manual.
    if (errorCode === "WHATSAPP_SPEND_LIMIT") return { kind: "pause", motivo: "LIMITE_GASTO", mensagem: input.errorMessage }
    if (errorCode === "PLAN_LIMIT_REACHED") return { kind: "pause", motivo: "PLAN_LIMIT_GASTO", mensagem: input.errorMessage }
    const templatePause = metaCode === null ? undefined : TEMPLATE_PAUSE.get(metaCode)
    if (templatePause) return { kind: "pause", motivo: templatePause, mensagem: input.errorMessage }
    if (metaCode !== null && NUMBER_THROTTLE_META_CODES.has(metaCode)) return { kind: "throttle", motivo: "RATE_LIMITED" }
    if (errorCode === "REQUEST_IN_PROGRESS") return { kind: "throttle", motivo: "RATE_LIMITED" }
    const outage = errorCode === "META_UNAVAILABLE" || errorCode === "CHANNEL_UNAVAILABLE"
    if (outage && !input.sentInCycle) return { kind: "throttle", motivo: "META_UNAVAILABLE" }
    const tentativas = input.tentativas + 1
    if ((input.retryable || outage) && tentativas < MAX_SEND_ATTEMPTS) return { kind: "retry", tentativas, proximaEm: now + retryDelayMs(tentativas) }
    return { kind: "fail", tentativas }
}
