import { NextResponse } from "next/server"
import type { ApiResponse } from "@/lib/types/api"

export type AuthErrorCode = "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "VIEW_AS_FORBIDDEN" | "VIEW_AS_INVALID" | "TERMS_ACCEPTANCE_REQUIRED" | "COMPANY_SETUP_REQUIRED"

/**
 * Erro tipado de autorização. 404 é usado para empresa inexistente, inativa ou sem vínculo —
 * sempre com a MESMA mensagem genérica, para nunca revelar se a empresa existe.
 */
export class AuthorizationError extends Error {
    readonly status: 401 | 403 | 404
    readonly code: AuthErrorCode
    /** Chaves que faltavam (apenas 403). */
    readonly missing: readonly string[]

    constructor(status: 401 | 403 | 404, message?: string, missing: readonly string[] = [], code?: AuthErrorCode) {
        super(
            message ??
                (status === 401 ? "Não autenticado" : status === 403 ? "Acesso restrito: permissão insuficiente" : "Não encontrado"),
        )
        this.name = "AuthorizationError"
        this.status = status
        this.code = code ?? (status === 401 ? "UNAUTHENTICATED" : status === 403 ? "FORBIDDEN" : "NOT_FOUND")
        this.missing = status === 403 ? missing : []
    }
}

export function isAuthorizationError(error: unknown): error is AuthorizationError {
    return error instanceof AuthorizationError
}

/** Resposta HTTP para um erro de autorização (o 2º parâmetro existe por compatibilidade). */
export function authErrorResponse(input: unknown, _shape?: "api" | "plain") {
    void _shape
    const error = isAuthorizationError(input) ? input : new AuthorizationError(403)
    const message = error.status === 404 ? "Não encontrado" : error.message
    return NextResponse.json<ApiResponse<never> & { missing?: readonly string[] }>(
        { success: false, error: message, code: error.code, ...(error.missing.length > 0 ? { missing: error.missing } : {}) },
        { status: error.status },
    )
}
