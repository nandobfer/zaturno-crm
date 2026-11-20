import axios from "axios"
import type { FieldPath, FieldValues, UseFormSetError } from "react-hook-form"

/** Erro de campo descoberto pelo servidor ao salvar (`details.fieldErrors` de um `DomainError`). */
export interface ServerFieldError {
    field: string
    reason: string
}

export interface FieldErrorDetails {
    fieldErrors: ServerFieldError[]
}

interface ErrorBody {
    code?: string
    details?: unknown
}

function isFieldErrorList(value: unknown): value is ServerFieldError[] {
    return Array.isArray(value) && value.every((item) => typeof item === "object" && item !== null && typeof (item as ServerFieldError).field === "string" && typeof (item as ServerFieldError).reason === "string")
}

/**
 * Erros de campo de uma resposta da API: `details.fieldErrors` (conferência ao salvar, ex.: SKU
 * duplicado) ou as `issues` do `VALIDATION_ERROR` (400 do Zod). Vazio = não é erro de campo.
 */
export function serverFieldErrors(error: unknown): ServerFieldError[] {
    if (!axios.isAxiosError(error)) return []
    const body = error.response?.data as ErrorBody | undefined
    const details = body?.details
    if (details && typeof details === "object" && isFieldErrorList((details as Partial<FieldErrorDetails>).fieldErrors)) {
        return (details as FieldErrorDetails).fieldErrors.filter((item) => item.field && item.field !== "root")
    }
    if (body?.code === "VALIDATION_ERROR" && Array.isArray(details)) {
        return details
            .filter((issue): issue is { path: Array<string | number>; message: string } => Array.isArray(issue?.path) && issue.path.length > 0 && typeof issue.message === "string")
            .map((issue) => ({ field: issue.path.join("."), reason: issue.message }))
    }
    return []
}

/**
 * Erro de campo explícito do servidor (`details.fieldErrors`): fica no campo, sem toast. O
 * `VALIDATION_ERROR` não conta: o formulário já confere o mesmo schema e, se escapar, o toast avisa.
 */
export function isFieldError(error: unknown): boolean {
    if (!axios.isAxiosError(error)) return false
    const details = (error.response?.data as ErrorBody | undefined)?.details
    return Boolean(details && typeof details === "object" && isFieldErrorList((details as Partial<FieldErrorDetails>).fieldErrors) && (details as FieldErrorDetails).fieldErrors.some((item) => item.field && item.field !== "root"))
}

/**
 * Aplica os erros de campo do servidor no formulário (`setError`); devolve se aplicou algum. Só
 * entram os campos que o formulário conhece (`fields`, quando informado).
 */
export function applyServerFieldErrors<T extends FieldValues>(setError: UseFormSetError<T>, error: unknown, fields?: readonly string[]): boolean {
    const items = serverFieldErrors(error).filter((item) => !fields || fields.some((field) => item.field === field || item.field.startsWith(`${field}.`)))
    for (const item of items) setError(item.field as FieldPath<T>, { type: "server", message: item.reason })
    return items.length > 0
}
