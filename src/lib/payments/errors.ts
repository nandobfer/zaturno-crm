import type { GatewayErrorCode } from "./types"

/** Mensagens pt-BR por código (exibidas no teste de conexão e nas telas). */
const MESSAGES: Record<GatewayErrorCode, string> = {
    invalid_key: "Chave de API inválida ou inativa.",
    expired_key: "A chave de API expirou.",
    insufficient_permissions: "A chave não tem a permissão necessária.",
    version_mismatch: "A chave é da API v1; crie uma chave da API v2.",
    rate_limited: "O gateway recusou por excesso de requisições. Tente novamente em instantes.",
    unavailable: "O gateway de pagamento não respondeu.",
    rejected: "O gateway de pagamento recusou a operação.",
    not_found: "O recurso não foi encontrado no gateway.",
}

/**
 * Erro do gateway, já normalizado pelo adapter. `detalhe` traz o texto do provedor (nunca a chave) e
 * `rota`, a rota que falhou — usada para citar a permissão que falta.
 */
export class GatewayError extends Error {
    readonly code: GatewayErrorCode
    readonly detalhe: string | null
    readonly rota: string | null
    readonly permissao: string | null

    constructor(code: GatewayErrorCode, options: { detalhe?: string | null; rota?: string | null; permissao?: string | null } = {}) {
        super(MESSAGES[code])
        this.name = "GatewayError"
        this.code = code
        this.detalhe = options.detalhe ?? null
        this.rota = options.rota ?? null
        this.permissao = options.permissao ?? null
    }

    /** Texto pronto para o admin (inclui a permissão quando a chave não tem acesso à rota). */
    describe(): string {
        if (this.code === "insufficient_permissions" && this.permissao) {
            return `A chave não tem a permissão ${this.permissao}${this.rota ? ` (rota ${this.rota})` : ""}.`
        }
        if (this.code === "rejected" && this.detalhe) return `O gateway recusou: ${this.detalhe}`
        return this.message
    }
}

export function isGatewayError(error: unknown): error is GatewayError {
    return error instanceof GatewayError
}

/** Falha transitória (vale tentar de novo depois). */
export function isTransientGatewayError(error: unknown): boolean {
    return isGatewayError(error) && (error.code === "unavailable" || error.code === "rate_limited")
}
