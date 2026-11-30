import { AiProviderError } from "@nandobfer/integracoes/modules/integrations/ia/ai/errors"
import { AiKeysExhaustedError } from "@nandobfer/integracoes/modules/integrations/ia/ai/api-keys"

/**
 * Erros de IA no CRM (ZC-75). `AiProviderError` e o esgotamento das chaves são os do módulo `/ia` da biblioteca (os
 * mesmos que o chaveiro e os provedores lançam); aqui ficam a resposta inválida (não aciona a reserva) e a mensagem
 * amigável do CRM, que nunca expõe o texto cru do provedor.
 */
export { AiProviderError, AiKeysExhaustedError }

/** O provedor respondeu, mas sem resultado utilizável (não aciona o fallback de provedor/modelo). */
export class AiInvalidResponseError extends AiProviderError {
    constructor(message: string) {
        super(message)
        this.name = "AiInvalidResponseError"
    }
}

export function describeAiError(error: unknown): string {
    if (error instanceof AiProviderError) return error.message
    const message = error instanceof Error ? error.message : String(error)
    // O código HTTP vem no erro da AI SDK (APICallError); a mensagem do provedor nem sempre o repete
    // (ex.: o Google no teto de gasto: "Your billing account has exceeded its monthly spending cap").
    const status = (error as { statusCode?: unknown } | null | undefined)?.statusCode
    if (/abort|timeout|timed out/i.test(message)) return "O provedor de IA não respondeu a tempo"
    if (status === 401 || status === 403 || /401|403|unauthori[sz]ed|api key|invalid.*key/i.test(message)) return "Credencial recusada pelo provedor de IA"
    if (/ECONNREFUSED|fetch failed|ENOTFOUND/i.test(message)) return "Provedor de IA inacessível"
    if (status === 429 || /429|rate limit|quota/i.test(message)) return "Limite de uso do provedor de IA atingido"
    return "Falha do provedor de IA"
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
