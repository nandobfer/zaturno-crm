import { EngramindError, engramindCodeOf } from "@engramind/client/server"
import { DomainError } from "@/lib/auth/company-route"

/**
 * Erros do Engramind no CRM (ZC-2): o que é indisponibilidade (fora do ar, sem configuração, sem token,
 * token recusado, 5xx, 429) — a ferramenta do agente enfileira e a tela mostra "tente novamente" — e o
 * que é recusa do conteúdo (validação, memória inexistente), que não adianta repetir.
 */

export class EngramindUnavailableError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "EngramindUnavailableError"
    }
}

const UNAVAILABLE_CODES = new Set(["UNREACHABLE", "PROXY_MASKED", "NOT_CONFIGURED", "AUTH_INVALID", "RATE_LIMITED", "TOKEN_REVOKED", "TOKEN_EXPIRED"])

export function isEngramindUnavailable(error: unknown): boolean {
    if (error instanceof EngramindUnavailableError) return true
    // A lib traduz rede/tempo esgotado para `ENGRAMIND_UNREACHABLE`; aqui só sobra o que escapou dela.
    if (!(error instanceof EngramindError)) return error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError" || error.message === "fetch failed")
    const code = engramindCodeOf(error)
    if (code && UNAVAILABLE_CODES.has(code)) return true
    return error.status >= 500 || error.status === 429
}

export const UNAVAILABLE_MESSAGE = "Engramind indisponível no momento. Tente novamente em instantes."
const NOT_CONFIGURED_MESSAGE = "Configure a integração Engramind (Administração › Integrações › Engramind) para usar as memórias do Agente Atendente."

/** Erro do Engramind → `DomainError` pt-BR para as rotas das telas. */
export function toMemoryDomainError(error: unknown): DomainError {
    if (error instanceof DomainError) return error
    if (error instanceof EngramindUnavailableError) return new DomainError(503, error.message, "ENGRAMIND_UNAVAILABLE")
    const code = engramindCodeOf(error)
    if (code === "NOT_CONFIGURED") return new DomainError(503, NOT_CONFIGURED_MESSAGE, "ENGRAMIND_NOT_CONFIGURED")
    if (code === "AUTH_INVALID") return new DomainError(503, "O Engramind recusou o token: repita a configuração automática em Integrações › Engramind.", "ENGRAMIND_AUTH_INVALID")
    if (code === "MEMORY_NOT_FOUND") return new DomainError(404, "Memória não encontrada")
    if (code === "VALIDATION_ERROR" && error instanceof EngramindError) return new DomainError(400, error.message, "ENGRAMIND_VALIDATION_ERROR")
    if (code === "MEMORY_DUPLICATE") return new DomainError(409, "Já existe uma memória com este texto.", "MEMORY_DUPLICATE")
    if (isEngramindUnavailable(error)) return new DomainError(503, UNAVAILABLE_MESSAGE, "ENGRAMIND_UNAVAILABLE")
    return new DomainError(502, error instanceof Error ? error.message : UNAVAILABLE_MESSAGE, "ENGRAMIND_ERROR")
}

export function notConfigured(): EngramindUnavailableError {
    return new EngramindUnavailableError(NOT_CONFIGURED_MESSAGE)
}
