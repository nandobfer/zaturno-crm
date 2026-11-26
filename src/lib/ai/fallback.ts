import { AiInvalidResponseError } from "./errors"
import { getAiProvider, type AiProviderId } from "./providers"

/**
 * Fallback de provedor/modelo (módulo PURO, servidor e testes): cada seletor de IA tem uma LISTA
 * ordenada (sem limite) de provedores de reserva. Quando o principal falha no provedor, o 1º item é
 * tentado; se falhar, o 2º, e assim até a lista acabar.
 *
 * Aciona: toda falha do provedor — credencial recusada, provedor não configurado, cota/limite (429),
 * erro do servidor (5xx), rede e tempo-limite. NÃO aciona: cancelamento por quem chamou e resposta
 * inválida (o provedor respondeu, mas sem resultado utilizável) — em qualquer tentativa, encerram a cadeia.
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

/** Tentativa feita na cadeia: `index` 0 = principal; 1… = posição na lista de fallbacks. */
export interface AiAttemptLog<C extends AiModelChoice = AiModelChoice> {
    choice: C
    index: number
    error: string | null
}

export type AiFallbackResult<T, C extends AiModelChoice = AiModelChoice> = AiAttempt<T> & { usedFallback: boolean; attempts: AiAttemptLog<C>[] }

export interface AiFallbackOptions<C extends AiModelChoice = AiModelChoice> {
    /** Condição extra para trocar (ex.: o turno ainda não executou ferramenta com efeito). Conferida antes de CADA troca. */
    canFallback?: () => boolean
    /** Aviso da troca (log): a tentativa anterior falhou e o próximo item assume. */
    onSwitch?: (change: { from: C; to: C; reason: string; index: number }) => void
}

export const sameModelChoice = (a: Pick<AiModelChoice, "provider" | "model" | "variant">, b: Pick<AiModelChoice, "provider" | "model" | "variant">) =>
    a.provider === b.provider && a.model === b.model && (a.variant ?? null) === (b.variant ?? null)

/** "principal", "1º fallback", "2º fallback"… */
export function attemptLabel(index: number): string {
    return index === 0 ? "principal" : `${index}º fallback`
}

/** Texto da falha quando todos falharam: cada provedor tentado, na ordem, com o motivo. */
export function allFailedMessage(attempts: readonly AiAttemptLog[]): string {
    const parts = attempts.map((attempt) => `${getAiProvider(attempt.choice.provider).name} (${attemptLabel(attempt.index)}): ${attempt.error ?? "falhou"}`)
    return `Todos os provedores falharam. ${parts.join("; ")}`
}

/**
 * Roda o principal e, se falhar no provedor (e `canFallback` permitir), percorre a lista de fallbacks
 * em ordem até um responder. Itens iguais ao principal ou a um já tentado são pulados. Sem fallback,
 * devolve a falha original sem alteração.
 */
export async function runWithAiFallback<T, C extends AiModelChoice = AiModelChoice>(
    primary: C,
    fallbacks: readonly C[] | null | undefined,
    attempt: (choice: C, index: number) => Promise<AiAttempt<T>>,
    options: AiFallbackOptions<C> = {},
): Promise<AiFallbackResult<T, C>> {
    const attempts: AiAttemptLog<C>[] = []
    const first = await attempt(primary, 0)
    attempts.push({ choice: primary, index: 0, error: first.ok ? null : first.error })
    if (first.ok || first.failure !== "provider") return { ...first, usedFallback: false, attempts }

    const tried: C[] = [primary]
    let last: AiAttempt<T> = first
    let previous = primary
    let index = 0
    for (const candidate of fallbacks ?? []) {
        index++
        if (tried.some((choice) => sameModelChoice(choice, candidate))) continue
        if (options.canFallback && !options.canFallback()) break
        options.onSwitch?.({ from: previous, to: candidate, reason: last.ok ? "" : last.error, index })
        tried.push(candidate)
        const result = await attempt(candidate, index)
        attempts.push({ choice: candidate, index, error: result.ok ? null : result.error })
        if (result.ok) return { ...result, usedFallback: true, attempts }
        last = result
        previous = candidate
        if (result.failure !== "provider") return { ...result, usedFallback: true, attempts }
    }
    if (attempts.length === 1) return { ...first, usedFallback: false, attempts }
    return { ok: false, error: allFailedMessage(attempts), failure: "provider", usedFallback: true, attempts }
}
