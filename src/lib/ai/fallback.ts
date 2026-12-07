import { runModelChain } from "@nandobfer/integracoes/ia/agents"
import { AiInvalidResponseError } from "./errors"
import { getAiProvider, type AiProviderId } from "./providers"

/**
 * Fallback de provedor/modelo (servidor e testes): cada seletor de IA tem uma LISTA ordenada (sem limite) de
 * provedores de reserva. Quando o principal falha no provedor, o 1º item é tentado; se falhar, o 2º, e assim até a
 * lista acabar. A corrente roda no core de agentes da biblioteca (`runModelChain`, ZC-75); aqui fica a regra do CRM:
 * o que conta como falha do provedor, a condição extra de troca (`canFallback`) e a mensagem final.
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

/**
 * Falha passageira do provedor (ZC-85), pela forma estruturada do erro e nunca pelo texto: tempo-limite da tentativa,
 * HTTP 408 ou 5xx, ou erro de chamada sem status que a AI SDK marca como repetível (rede). Limite de uso (429),
 * recusa (4xx) e cancelamento de quem chamou não são passageiros.
 */
export function isTransientAiFailure(error: unknown, callerSignal?: AbortSignal | null): boolean {
    if (callerSignal?.aborted) return false
    const shape = error as { name?: unknown; statusCode?: unknown; isRetryable?: unknown } | null | undefined
    // Cancelamento sem o sinal de quem chamou = o tempo-limite da própria tentativa.
    if (shape?.name === "TimeoutError" || shape?.name === "AbortError") return true
    const status = typeof shape?.statusCode === "number" ? shape.statusCode : null
    if (status !== null) return status === 408 || status >= 500
    return shape?.isRetryable === true
}

export type AiAttempt<T> = { ok: true; value: T } | { ok: false; error: string; failure: AiFailureKind; transient?: boolean }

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
    // Corrente sem repetidos (mesmo provedor, modelo e variante), guardando a posição de cada item na lista salva.
    const chain: { choice: C; index: number }[] = [{ choice: primary, index: 0 }]
    ;(fallbacks ?? []).forEach((candidate, position) => {
        if (!chain.some((item) => sameModelChoice(item.choice, candidate))) chain.push({ choice: candidate, index: position + 1 })
    })
    const attempts: AiAttemptLog<C>[] = []
    const run = await runModelChain(
        chain,
        async ({ choice, index }) => {
            const result = await attempt(choice, index)
            attempts.push({ choice, index, error: result.ok ? null : result.error })
            return result
        },
        {
            // Só a falha do provedor troca de modelo, e só se a condição extra (conferida antes de CADA troca) permitir.
            shouldFallback: (result) => !result.ok && result.failure === "provider" && (!options.canFallback || options.canFallback()),
            reason: (result) => (result.ok ? "" : result.error),
            onSwitch: ({ from, to, reason }) => options.onSwitch?.({ from: from.choice, to: to.choice, reason, index: to.index }),
        },
    )
    const last = run.result
    const usedFallback = attempts.length > 1
    if (last.ok || last.failure !== "provider" || !usedFallback) return { ...last, usedFallback, attempts }
    return { ok: false, error: allFailedMessage(attempts), failure: "provider", usedFallback: true, attempts }
}
