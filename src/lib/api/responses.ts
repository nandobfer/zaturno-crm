import { NextResponse } from "next/server"
import type { ZodError } from "zod"
import type { ApiResponse, PaginatedResponse } from "@/lib/types/api"

export function ok<T>(data: T, init?: ResponseInit) {
    return NextResponse.json<ApiResponse<T>>({ success: true, data }, init)
}

export function created<T>(data: T) {
    return ok(data, { status: 201 })
}

/** Resposta `PaginatedResponse` (página 1-based). */
export function paginated<T>(items: T[], pagination: { page: number; limit: number; total: number }, meta?: Record<string, unknown>) {
    return NextResponse.json<PaginatedResponse<T>>({
        success: true,
        data: items,
        pagination: { ...pagination, totalPages: pagination.limit > 0 ? Math.ceil(pagination.total / pagination.limit) : 0 },
        ...(meta ? { meta } : {}),
    })
}

export function fail(status: number, error: string, code?: string, details?: unknown) {
    return NextResponse.json<ApiResponse<never>>(
        { success: false, error, ...(code ? { code } : {}), ...(details !== undefined ? { details } : {}) },
        { status },
    )
}

/** 404 genérica: mesma resposta para slug inexistente, empresa inativa ou sem acesso. */
export function notFoundResponse() {
    return fail(404, "Não encontrado")
}

export function validationError(error: ZodError) {
    return fail(400, "Dados inválidos", "VALIDATION_ERROR", error.issues)
}
