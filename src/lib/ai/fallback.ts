import { AiInvalidResponseError } from "./errors"
import { getAiProvider, type AiProviderId } from "./providers"

/**
 * Fallback de provedor/modelo (módulo PURO, servidor e testes): cada seletor de IA tem UM provedor
 * de reserva opcional, tentado uma vez quando o principal falha no provedor.
 *
 * Aciona: toda falha do provedor — credencial recusada, provedor não configurado, cota/limite (429),
 * erro do servidor (5xx), rede e tempo-limite. NÃO aciona: cancelamento por quem chamou e resposta
 * inválida (o provedor respondeu, mas sem resultado utilizável).
 */

export interface AiModelChoice {
    provider: AiProviderId
    model: string
    variant?: string | null
}

/** `provider` = falha do provedor (aciona o fallback); `aborted` = cancelado por quem chamou; `invalid` = resposta inutilizável. */
export type AiFailureKind = "provider" | "aborted" | "invalid"

/** Erros da AI SDK em que o provedor respondeu, mas o resultado não serve (ou a falha é do próprio CRM). */
const INVALID_RESPONSE_ERROR = /(ToolExecutionError|NoSuchToolError|InvalidToolInputError|NoObjectGeneratedError|TypeValidationError|JSONParseError|NoOutputGeneratedError)/

/** Classifica pela forma estruturada do erro (classe/nome e sinal de cancelamento), nunca pelo texto. */
export function classifyAiFailure(error: unknown, callerSignal?: AbortSignal | null): AiFailureKind {
    if (callerSignal?.aborted) return "aborted"
    if (error instanceof AiInvalidResponseError) return "invalid"
    if (error instanceof Error && INVALID_RESPONSE_ERROR.test(error.name)) return "invalid"
    return "provider"
}

export type AiAttempt<T> = { ok: true; value: T } | { ok: false; error: string; failure: AiFailureKind }

export type AiFallbackResult<T> = (AiAttempt<T> & { ok: true; usedFallback: boolean }) | (AiAttempt<T> & { ok: false; usedFallback: boolean })

export interface AiFallbackOptions {
    /** Condição extra para trocar (ex.: o turno ainda não executou ferramenta com efeito). */
    canFallback?: () => boolean
    /** Aviso da troca (log): o principal falhou e o fallback assume. */
    onSwitch?: (change: { from: AiModelChoice; to: AiModelChoice; reason: string }) => void
}

export const sameModelChoice = (a: Pick<AiModelChoice, "provider" | "model" | "variant">, b: Pick<AiModelChoice, "provider" | "model" | "variant">) =>
    a.provider === b.provider && a.model === b.model && (a.variant ?? null) === (b.variant ?? null)

/** Texto da falha quando o fallback também falhou: a do fallback, com a do principal como contexto. */
export function bothFailedMessage(primary: AiModelChoice, primaryError: string, fallback: AiModelChoice, fallbackError: string): string {
    return `${getAiProvider(fallback.provider).name} (reserva) falhou: ${fallbackError}. O principal (${getAiProvider(primary.provider).name}) também falhou: ${primaryError}`
}

/**
 * Roda a tentativa com o principal e, se falhar no provedor (e `canFallback` permitir), UMA vez com o
 * fallback. Sem fallback configurado, devolve a falha original sem alteração.
 */
export async function runWithAiFallback<T>(primary: AiModelChoice, fallback: AiModelChoice | null | undefined, attempt: (choice: AiModelChoice, isFallback: boolean) => Promise<AiAttempt<T>>, options: AiFallbackOptions = {}): Promise<AiFallbackResult<T>> {
    const first = await attempt(primary, false)
    if (first.ok || first.failure !== "provider" || !fallback || sameModelChoice(primary, fallback) || (options.canFallback && !options.canFallback())) return { ...first, usedFallback: false }
    options.onSwitch?.({ from: primary, to: fallback, reason: first.error })
    const second = await attempt(fallback, true)
    if (second.ok) return { ...second, usedFallback: true }
    return { ...second, error: second.failure === "aborted" ? second.error : bothFailedMessage(primary, first.error, fallback, second.error), usedFallback: true }
}
