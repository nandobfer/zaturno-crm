import { debugFetch, integrationDebug } from "@/lib/integrations/debug"
import { loggerFor } from "@/lib/logger"
import { fetchWithKeyFailover, type AiProviderKey } from "./api-keys"
import { AiInvalidResponseError, AiProviderError, describeAiError } from "./errors"
import { classifyAiFailure, runWithAiFallback } from "./fallback"
import type { JevAnswer, JevQuestion } from "./jev-decisions"
import { keysExhaustedFrom } from "./key-rotation"
import type { AiModelDto } from "./providers"
import { callCostFields } from "./pricing/record"
import { recordAiUsage } from "./usage"

/**
 * JEV (TypeSafe) — SOMENTE servidor. Cópia adaptada do my-tasks.
 *
 * O JEV é um modelo "System One" de **decisão estruturada**: `POST /v1/systemone` recebe um estado
 * (`state`) e perguntas tipadas (`questions`) e devolve respostas estruturadas (`answers`), sem
 * gerar texto. Cada requisição registra o consumo em `ai_usage_logs` (sem conteúdo).
 */

export const JEV_API_URL = "https://api.typesafe.ai/v1"

async function jevFetch(path: string, init: Pick<RequestInit, "method" | "headers" | "body" | "signal">): Promise<Response> {
    try {
        return await debugFetch(integrationDebug("ai_jev"), "JEV", `${JEV_API_URL}${path}`, { ...init, cache: "no-store" })
    } catch (error) {
        if (error instanceof Error && /abort|timeout/i.test(`${error.name} ${error.message}`)) throw new AiProviderError("O JEV não respondeu a tempo")
        throw new AiProviderError(`Não foi possível conectar ao JEV: ${error instanceof Error ? error.message : String(error)}`)
    }
}

/** Modelos e aliases aceitos no campo `model` (`jev-latest`, `jev-preview`…). `key` confere só aquela chave; sem ele, rodízio. */
export async function listJevModels(signal?: AbortSignal, key?: AiProviderKey): Promise<AiModelDto[]> {
    const { response: res } = await fetchWithKeyFailover("jev", (attempt) => jevFetch("/models", { headers: { Authorization: `Bearer ${attempt.apiKey}`, Accept: "application/json" }, signal }), {
        keys: key ? [key] : undefined,
    })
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
    /** Tempo-limite de cada modelo, nova tentativa incluída (padrão 3 s): cada fallback tem o próprio prazo. */
    timeoutMs?: number
    /** Modelos do JEV de reserva, tentados em ordem quando o anterior falha no provedor. */
    fallbackModels?: readonly string[] | null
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
 * (`retry-after`) couber no prazo. Falha no provedor com `fallbackModels` configurados: tenta os
 * modelos de reserva em ordem. Lança `AiProviderError` (mensagem pt-BR) se nada der certo; quem chama decide o
 * que fazer sem o JEV. Um registro de consumo por modelo tentado (resultado final de cada um).
 */
export async function askJevSystemOne(input: JevSystemOneInput): Promise<JevResponse> {
    let firstError: unknown = null
    const result = await runWithAiFallback<JevResponse>(
        { provider: "jev", model: input.model },
        (input.fallbackModels ?? []).map((model) => ({ provider: "jev" as const, model })),
        async (choice, index) => {
            try {
                return { ok: true, value: await askJevOnce(input, choice.model, index > 0) }
            } catch (error) {
                if (index === 0) firstError = error
                return { ok: false, error: error instanceof Error ? error.message : String(error), failure: classifyAiFailure(error, input.signal) }
            }
        },
        { onSwitch: ({ from, to, reason, index }) => loggerFor({ module: "ai", feature: input.usage.feature, ...(input.usage.companyId ? { companyId: input.usage.companyId } : {}) }).warn({ from: from.model, to: to.model, index, reason }, "[ai] JEV falhou: usando o próximo modelo de reserva") },
    )
    if (result.ok) return result.value
    if (!result.usedFallback && firstError instanceof AiProviderError) throw firstError
    throw new AiProviderError(result.error)
}

async function askJevOnce(input: JevSystemOneInput, model: string, isFallback: boolean): Promise<JevResponse> {
    const startedAt = Date.now()
    const timeoutMs = input.timeoutMs ?? JEV_DEFAULT_TIMEOUT_MS
    let body: Partial<JevResponse> | undefined
    let failure: string | null = null
    let apiKeyId: string | null = null
    try {
        const timeout = AbortSignal.timeout(timeoutMs)
        const signal = input.signal ? AbortSignal.any([timeout, input.signal]) : timeout
        // Corpo em bytes: o debug da integração (canal global) não registra o estado, que traz dados da conversa.
        const payload = JSON.stringify({ model, state: input.state, questions: input.questions })
        const send = (key: AiProviderKey) => {
            apiKeyId = key.id
            return jevFetch("/systemone", {
                method: "POST",
                headers: { Authorization: `Bearer ${key.apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
                body: new TextEncoder().encode(payload),
                signal,
            })
        }
        // Rodízio por chamada: falha de chave (401/402/403/429) passa para a próxima; a que respondeu recebe o consumo.
        let res: Response
        let responder: AiProviderKey
        try {
            const result = await fetchWithKeyFailover("jev", send)
            res = result.response
            responder = result.key
            apiKeyId = result.key.id
        } catch (error) {
            const exhausted = keysExhaustedFrom(error)
            if (exhausted) apiKeyId = exhausted.lastKeyId
            throw error
        }
        // Com uma chave só (ou 529, que não é falha da chave), o limite volta aqui: UMA nova tentativa na mesma chave.
        if (RATE_LIMIT_MESSAGES[res.status]) {
            const delay = retryAfterMs(res.headers?.get("retry-after") ?? null)
            const remaining = timeoutMs - (Date.now() - startedAt)
            if (delay >= remaining) throw new AiProviderError(RATE_LIMIT_MESSAGES[res.status]!)
            await wait(delay)
            res = await send(responder)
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
        const usage = { inputTokens: body?.usage?.input_tokens ?? null, outputTokens: body?.usage?.output_tokens ?? null }
        const respondedModel = body?.model || model
        // Tarifa do JEV como custo de tabela (ZC-63); sem tokens informados, a chamada fica sem custo.
        const cost = usage.inputTokens !== null || usage.outputTokens !== null ? await callCostFields({ provider: "jev", model: respondedModel, startedAt: new Date(startedAt), totalUsage: usage }) : null
        await recordAiUsage({
            feature: input.usage.feature,
            companyId: input.usage.companyId,
            provider: "jev",
            model: respondedModel,
            apiKeyId,
            fallback: isFallback,
            ok: failure === null,
            error: failure,
            durationMs: Date.now() - startedAt,
            usage,
            startedAt: new Date(startedAt),
            ...(cost ?? {}),
        })
    }
}
