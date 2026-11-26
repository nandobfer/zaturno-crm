import { AiProviderError } from "./errors"

/**
 * Rodízio das chaves em uso de um provedor de IA (ZC-53, portado do Opex) — módulo PURO. A ordem do
 * rodízio, quais respostas contam como falha da chave (e passam para a próxima), a mensagem e o erro
 * quando todas falham.
 */

/** Falhas da chave (não do pedido): recusada (401/403), sem saldo (402) e limite ou cota (429). 5xx não conta. */
export const KEY_FAILURE_STATUSES = [401, 402, 403, 429] as const

export function isKeyFailureStatus(status: number): boolean {
    return (KEY_FAILURE_STATUSES as readonly number[]).includes(status)
}

/** A lista começando na posição `cursor` (circular). */
export function rotateFrom<T>(list: readonly T[], cursor: number): T[] {
    if (list.length === 0) return []
    const start = ((cursor % list.length) + list.length) % list.length
    return [...list.slice(start), ...list.slice(0, start)]
}

export interface KeyFailure {
    name: string
    status: number
}

export function keyFailureReason(status: number): string {
    if (status === 401 || status === 403) return "chave recusada"
    if (status === 402) return "sem saldo ou cota"
    if (status === 429) return "limite ou cota"
    return "falha"
}

/** Ex.: Todas as chaves em uso do Gemini falharam: “Pessoal” (HTTP 401, chave recusada), “Trabalho” (HTTP 429, limite ou cota). */
export function keyFailuresMessage(label: string, failures: readonly KeyFailure[]): string {
    const list = failures.map((failure) => `“${failure.name}” (HTTP ${failure.status}, ${keyFailureReason(failure.status)})`).join(", ")
    return `Todas as chaves em uso do ${label} falharam: ${list}.`
}

/** Todas as chaves tentadas falharam; `lastKeyId` é a última tentada (atribuição do registro de uso; `null` = `.env`). */
export class AiKeysExhaustedError extends AiProviderError {
    constructor(
        message: string,
        readonly failures: KeyFailure[],
        readonly lastKeyId: string | null,
    ) {
        super(message)
        this.name = "AiKeysExhaustedError"
    }
}

/** Erro da chamada que esgotou as chaves, também quando a SDK o embrulha (`cause`). */
export function keysExhaustedFrom(error: unknown): AiKeysExhaustedError | null {
    let current: unknown = error
    for (let depth = 0; depth < 4 && current; depth++) {
        if (current instanceof AiKeysExhaustedError) return current
        current = (current as { cause?: unknown }).cause
    }
    return null
}
