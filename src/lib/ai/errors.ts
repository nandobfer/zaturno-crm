/** Falha acionável de um provedor de IA (mensagem em pt-BR, sem segredos). */
export class AiProviderError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "AiProviderError"
    }
}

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
