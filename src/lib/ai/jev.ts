import { debugFetch, integrationDebug } from "@/lib/integrations/debug"
import { loggerFor } from "@/lib/logger"
import { requireAiProviderKey } from "./api-keys"
import { AiInvalidResponseError, AiProviderError, describeAiError } from "./errors"
import { classifyAiFailure, runWithAiFallback } from "./fallback"
import type { JevAnswer, JevQuestion } from "./jev-decisions"
import type { AiModelDto } from "./providers"
import { recordAiUsage } from "./usage"

/**
 * JEV (TypeSafe) — SOMENTE servidor. Cópia adaptada do my-tasks.
 *
 * O JEV é um modelo "System One" de **decisão estruturada**: `POST /v1/systemone` recebe um estado
 * (`state`) e perguntas tipadas (`questions`) e devolve respostas estruturadas (`answers`), sem
 * gerar texto. Cada requisição registra o consumo em `ai_usage_logs` (sem conteúdo).
 */

export const JEV_API_URL = "https://api.typesafe.ai/v1"

async function getJevApiKey(): Promise<string> {
    return (await requireAiProviderKey("jev")).apiKey
}

async function jevFetch(path: string, init: Pick<RequestInit, "method" | "headers" | "body" | "signal">): Promise<Response> {
    try {
        return await debugFetch(integrationDebug("ai_jev"), "JEV", `${JEV_API_URL}${path}`, { ...init, cache: "no-store" })
    } catch (error) {
        if (error instanceof Error && /abort|timeout/i.test(`${error.name} ${error.message}`)) throw new AiProviderError("O JEV não respondeu a tempo")
        throw new AiProviderError(`Não foi possível conectar ao JEV: ${error instanceof Error ? error.message : String(error)}`)
    }
}

/** Modelos e aliases aceitos no campo `model` (`jev-latest`, `jev-preview`…). */
export async function listJevModels(signal?: AbortSignal): Promise<AiModelDto[]> {
    const apiKey = await getJevApiKey()
    const res = await jevFetch("/models", { headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" }, signal })
    if (res.status === 401 || res.status === 403) throw new AiProviderError(`O JEV recusou a API key (HTTP ${res.status})`)
    if (!res.ok) throw new AiProviderError(`O JEV respondeu HTTP ${res.status}`)
    const body = (await res.json()) as { models?: Array<{ name: string }> }
    return (body.models ?? []).map((model) => ({ id: model.name, name: model.name, variants: [], group: null, contextWindow: null }))
}

// ── System One (decisão estruturada) ─────────────────────────────────────────

export interface JevResponse {
    model?: string
    answers: Record<string, JevAnswer>
    usage?: { input_tokens?: number; output_tokens?: number }
}

export interface JevSystemOneInput {
    model: string
    /** Estado avaliado: texto ou objeto JSON (as perguntas são julgadas contra ele). */
    state: unknown
    questions: Record<string, JevQuestion>
    /** Uso (feature) e empresa, para o consumo. */
    usage: { feature: string; companyId?: string | null }
    signal?: AbortSignal
    /** Tempo-limite de cada modelo, nova tentativa incluída (padrão 3 s): o fallback tem o próprio prazo. */
    timeoutMs?: number
    /** Modelo do JEV de reserva, tentado uma vez quando o principal falha no provedor. */
    fallbackModel?: string | null
}

/** A maioria das consultas leva ~100 ms: 3 s cobrem a latência e uma nova tentativa curta. */
export const JEV_DEFAULT_TIMEOUT_MS = 3000
/** Espera da nova tentativa no 429/529 sem `retry-after`. */
export const JEV_RETRY_FALLBACK_MS = 250

const RATE_LIMIT_MESSAGES: Record<number, string> = { 429: "O JEV está no limite de requisições", 529: "O JEV está sobrecarregado" }

/** `retry-after` em segundos ou data HTTP → milissegundos (sem cabeçalho válido: o padrão). */
export function retryAfterMs(header: string | null, now = Date.now()): number {
    if (!header?.trim()) return JEV_RETRY_FALLBACK_MS
    const seconds = Number(header)
    if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
    const date = Date.parse(header)
    return Number.isNaN(date) ? JEV_RETRY_FALLBACK_MS : Math.max(0, date - now)
}

let wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
/** Testes: troca a espera da nova tentativa. */
export function setJevWait(fn: ((ms: number) => Promise<void>) | null) {
    wait = fn ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
}

/**
 * Envia `state` + `questions` e devolve as respostas. No 429/529 faz UMA nova tentativa, se a espera
 * (`retry-after`) couber no prazo. Falha no provedor com `fallbackModel` configurado: tenta uma vez o
 * modelo de reserva. Lança `AiProviderError` (mensagem pt-BR) se nada der certo; quem chama decide o
 * que fazer sem o JEV. Um registro de consumo por modelo tentado (resultado final de cada um).
 */
export async function askJevSystemOne(input: JevSystemOneInput): Promise<JevResponse> {
    const errors = new Map<boolean, unknown>()
    const result = await runWithAiFallback<JevResponse>(
        { provider: "jev", model: input.model },
        input.fallbackModel ? { provider: "jev", model: input.fallbackModel } : null,
        async (choice, isFallback) => {
            try {
                return { ok: true, value: await askJevOnce(input, choice.model, isFallback) }
            } catch (error) {
                errors.set(isFallback, error)
                return { ok: false, error: error instanceof Error ? error.message : String(error), failure: classifyAiFailure(error, input.signal) }
            }
        },
        { onSwitch: ({ from, to, reason }) => loggerFor({ module: "ai", feature: input.usage.feature, ...(input.usage.companyId ? { companyId: input.usage.companyId } : {}) }).warn({ from: from.model, to: to.model, reason }, "[ai] JEV principal falhou: usando o modelo de reserva") },
    )
    if (result.ok) return result.value
    const last = errors.get(result.usedFallback)
    if (!result.usedFallback && last instanceof AiProviderError) throw last
    throw new AiProviderError(result.error)
}

async function askJevOnce(input: JevSystemOneInput, model: string, isFallback: boolean): Promise<JevResponse> {
    const startedAt = Date.now()
    const timeoutMs = input.timeoutMs ?? JEV_DEFAULT_TIMEOUT_MS
    let body: Partial<JevResponse> | undefined
    let failure: string | null = null
    let apiKeyId: string | null = null
    try {
        const key = await requireAiProviderKey("jev")
        const apiKey = key.apiKey
        apiKeyId = key.apiKeyId
        const timeout = AbortSignal.timeout(timeoutMs)
        const signal = input.signal ? AbortSignal.any([timeout, input.signal]) : timeout
        // Corpo em bytes: o debug da integração (canal global) não registra o estado, que traz dados da conversa.
        const payload = JSON.stringify({ model, state: input.state, questions: input.questions })
        const send = () =>
            jevFetch("/systemone", {
                method: "POST",
                headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
                body: new TextEncoder().encode(payload),
                signal,
            })
        let res = await send()
        if (RATE_LIMIT_MESSAGES[res.status]) {
            const delay = retryAfterMs(res.headers?.get("retry-after") ?? null)
            const remaining = timeoutMs - (Date.now() - startedAt)
            if (delay >= remaining) throw new AiProviderError(RATE_LIMIT_MESSAGES[res.status]!)
            await wait(delay)
            res = await send()
            if (RATE_LIMIT_MESSAGES[res.status]) throw new AiProviderError(RATE_LIMIT_MESSAGES[res.status]!)
        }
        if (res.status === 401 || res.status === 403) throw new AiProviderError(`O JEV recusou a API key (HTTP ${res.status})`)
        if (res.status === 400 || res.status === 422) throw new AiProviderError(`O JEV recusou a requisição (HTTP ${res.status}): confira o modelo e as perguntas`)
        if (!res.ok) throw new AiProviderError(`O JEV respondeu HTTP ${res.status}`)
        body = (await res.json()) as Partial<JevResponse>
        if (!body?.answers) throw new AiInvalidResponseError("O JEV não devolveu respostas")
        return body as JevResponse
    } catch (error) {
        failure = error instanceof AiProviderError ? error.message : describeAiError(error)
        throw error instanceof AiProviderError ? error : new AiProviderError(failure)
    } finally {
        await recordAiUsage({
            feature: input.usage.feature,
            companyId: input.usage.companyId,
            provider: "jev",
            model: body?.model || model,
            apiKeyId,
            fallback: isFallback,
            ok: failure === null,
            error: failure,
            durationMs: Date.now() - startedAt,
            usage: { inputTokens: body?.usage?.input_tokens ?? null, outputTokens: body?.usage?.output_tokens ?? null },
        })
    }
}
