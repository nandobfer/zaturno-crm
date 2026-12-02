import { DomainError } from "@/lib/auth/company-route"
import type { ValidationFailure } from "../meta/account-validation"
import { EMBEDDED_SIGNUP_STEP_LABELS, type EmbeddedSignupStep } from "./types"

/**
 * Erros por etapa do Cadastro incorporado (ZC-81): a mensagem começa pela etapa legível e `details.etapa` diz qual
 * falhou, para a tela marcá-la. Limite do plano e número já cadastrado seguem com o código e a mensagem originais (o
 * cliente HTTP trata o `PLAN_LIMIT_REACHED` pelo aviso global).
 */

const KEEP_MESSAGE = new Set(["PLAN_LIMIT_REACHED", "NUMBER_ALREADY_REGISTERED"])

export function stepFailure(step: EmbeddedSignupStep, failure: ValidationFailure): DomainError {
    const message = `${EMBEDDED_SIGNUP_STEP_LABELS[step]}: ${failure.reason}`
    const details = { etapa: step, ...(failure.field ? { fieldErrors: [{ field: failure.field, reason: failure.reason }] } : {}) }
    return new DomainError(failure.retryable ? 503 : 422, message, failure.code, details)
}

/** Roda uma etapa; `DomainError` lançado dentro dela ganha a etapa (mantendo os `fieldErrors`). */
export async function atStep<T>(step: EmbeddedSignupStep, run: () => Promise<T>): Promise<T> {
    try {
        return await run()
    } catch (error) {
        if (!(error instanceof DomainError)) throw error
        const previous = error.details && typeof error.details === "object" ? (error.details as Record<string, unknown>) : {}
        const message = error.code && KEEP_MESSAGE.has(error.code) ? error.message : `${EMBEDDED_SIGNUP_STEP_LABELS[step]}: ${error.message}`
        throw new DomainError(error.status, message, error.code, { ...previous, etapa: step })
    }
}
