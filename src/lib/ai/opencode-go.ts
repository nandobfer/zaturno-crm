import type { LanguageModel } from "ai"
import { randomUUID } from "node:crypto"
import { debugFetch, integrationDebug, sdkDebugFetch } from "@/lib/integrations/debug"
import { loggerFor } from "@/lib/logger"
import { createKeyFailoverFetch, fetchWithKeyFailover, requireAiProviderKeyOrder, type AiProviderKey } from "./api-keys"
import { AiProviderError } from "./errors"
import { OPENCODE_GO_API_URL, OPENCODE_GO_USER_AGENT, opencodeGoRoute, opencodeGoStatusMessage, toOpencodeGoModels, type OpencodeGoRawModel } from "./opencode-go-models"
import type { AiModelDto } from "./providers"
import { addStepCost, createOpencodeGoCostScanner, type AiStepCost } from "./provider-cost"

/**
 * OpenCode Go — SOMENTE servidor (adaptado do My Tasks). Inferência pela API do gateway do Go com a
 * chave da assinatura (`oc_sk_…`, chaves em uso do chaveiro, em rodízio), sem sessão do OpenCode. Cada modelo é
 * chamado pela API que o catálogo do Go declara (Chat Completions, Responses, Messages ou Generate
 * Content), com a SDK correspondente da Vercel AI SDK.
 */

const LABEL = "OpenCode Go"
const CATALOG_CACHE_MS = 2 * 60_000
/** Limite da consulta ao catálogo no caminho da geração: catálogo lento não segura a chamada. */
export const OPENCODE_GO_CATALOG_TIMEOUT_MS = 5_000
/** Modelo que não existe: o Go valida a chave antes do modelo (401 = chave recusada, 400 = aceita), sem gerar nada. */
export const OPENCODE_GO_PROBE_MODEL = "__crm_probe__"

const log = () => loggerFor({ module: "ai", provider: "opencode-go" })

let catalogCache: { at: number; list: OpencodeGoRawModel[] } | null = null

export function clearOpencodeGoCatalogCache(): void {
    catalogCache = null
}

function networkError(error: unknown): AiProviderError {
    return new AiProviderError(`Não foi possível conectar ao OpenCode Go: ${error instanceof Error ? error.message : String(error)}`)
}

async function loadCatalog(signal?: AbortSignal, fresh = false, key?: AiProviderKey): Promise<OpencodeGoRawModel[]> {
    if (!key && !fresh && catalogCache && Date.now() - catalogCache.at < CATALOG_CACHE_MS) return catalogCache.list
    let res: Response
    try {
        res = (
            await fetchWithKeyFailover(
                "opencode-go",
                (attempt) =>
                    debugFetch(integrationDebug("ai_opencode_go"), LABEL, `${OPENCODE_GO_API_URL}/models`, {
                        headers: { Authorization: `Bearer ${attempt.apiKey}`, "User-Agent": OPENCODE_GO_USER_AGENT, Accept: "application/json" },
                        cache: "no-store",
                        signal,
                    }),
                { keys: key ? [key] : undefined },
            )
        ).response
    } catch (error) {
        if (error instanceof AiProviderError) throw error
        throw networkError(error)
    }
    const known = opencodeGoStatusMessage(res.status)
    if (known) throw new AiProviderError(known)
    if (!res.ok) throw new AiProviderError(`O OpenCode Go respondeu HTTP ${res.status} ao listar os modelos`)
    const body = (await res.json()) as { data?: OpencodeGoRawModel[] }
    const list = Array.isArray(body.data) ? body.data : []
    catalogCache = { at: Date.now(), list }
    return list
}

export async function listOpencodeGoModels(signal?: AbortSignal, key?: AiProviderKey): Promise<AiModelDto[]> {
    return toOpencodeGoModels(await loadCatalog(signal, true, key))
}

/**
 * Catálogo para a geração: limite próprio de poucos segundos. Falhou: usa o último catálogo lido
 * (mesmo vencido), com aviso no log; sem nenhum, `null`. Cancelamento de quem pediu é repassado.
 */
async function catalogForGeneration(signal?: AbortSignal): Promise<OpencodeGoRawModel[] | null> {
    const timeout = AbortSignal.timeout(OPENCODE_GO_CATALOG_TIMEOUT_MS)
    try {
        return await loadCatalog(signal ? AbortSignal.any([signal, timeout]) : timeout)
    } catch (error) {
        if (signal?.aborted) throw error
        const reason = error instanceof Error ? error.message : String(error)
        if (catalogCache) {
            log().warn({ err: reason }, "[opencode-go] catálogo indisponível; usando o último catálogo lido")
            return catalogCache.list
        }
        log().warn({ err: reason }, "[opencode-go] catálogo indisponível e sem cópia anterior")
        return null
    }
}

/**
 * Confirma a chave (a lista de modelos não prova nada): um pedido a um modelo inexistente volta 401
 * com chave inválida e 400 com chave aceita, sem consumir a cota.
 */
export async function verifyOpencodeGoKey(signal?: AbortSignal, key?: AiProviderKey): Promise<void> {
    let res: Response
    try {
        res = (
            await fetchWithKeyFailover(
                "opencode-go",
                (attempt) =>
                    debugFetch(integrationDebug("ai_opencode_go"), LABEL, `${OPENCODE_GO_API_URL}/chat/completions`, {
                        method: "POST",
                        headers: { Authorization: `Bearer ${attempt.apiKey}`, "Content-Type": "application/json", "User-Agent": OPENCODE_GO_USER_AGENT, "x-opencode-session": `crm-probe-${randomUUID()}` },
                        body: JSON.stringify({ model: OPENCODE_GO_PROBE_MODEL, messages: [{ role: "user", content: "." }], max_tokens: 1 }),
                        cache: "no-store",
                        signal,
                    }),
                { keys: key ? [key] : undefined },
            )
        ).response
    } catch (error) {
        if (error instanceof AiProviderError) throw error
        throw networkError(error)
    }
    if (res.status === 401) throw new AiProviderError(opencodeGoStatusMessage(401)!)
    if (res.status >= 500) throw new AiProviderError(`O OpenCode Go respondeu HTTP ${res.status} ao conferir a chave`)
}

/** Medidor do custo das respostas do Go numa geração (lido na hora de registrar o consumo; ZC-63, portado do Opex). */
export interface OpencodeGoMeter {
    /** Custo acumulado desde a última leitura (e zera). */
    take(): AiStepCost | null
}

/** Repassa os bytes sem alterar e lê o custo de cada resposta (SSE ou JSON). */
function meteredBody(body: ReadableStream<Uint8Array>, onCost: (cost: AiStepCost) => void): ReadableStream<Uint8Array> {
    const decoder = new TextDecoder()
    const scanner = createOpencodeGoCostScanner(onCost)
    return body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
            transform(chunk, controller) {
                scanner.push(decoder.decode(chunk, { stream: true }))
                controller.enqueue(chunk)
            },
            flush() {
                scanner.push(decoder.decode())
                scanner.end()
            },
        }),
    )
}

/**
 * `fetch` das SDKs: cabeçalhos exigidos pelo Go, debug sem o corpo (prompts) e leitura do custo informado na
 * resposta (`usage.cost` + `usage.opencode`). A chave (`Authorization`) entra pelo rodízio (`createKeyFailoverFetch`),
 * que envolve este `fetch`.
 */
function opencodeGoFetch(session: string, onCost: (cost: AiStepCost) => void): typeof fetch {
    const base = sdkDebugFetch(integrationDebug("ai_opencode_go"), LABEL, (headers) => {
        headers.set("User-Agent", OPENCODE_GO_USER_AGENT)
        headers.set("x-opencode-session", session)
    })
    return (async (input: RequestInfo | URL, init?: RequestInit) => {
        const response = await base(input, init)
        if (!response.body) return response
        return new Response(meteredBody(response.body, onCost), { status: response.status, statusText: response.statusText, headers: response.headers })
    }) as typeof fetch
}

export interface OpencodeGoModel {
    model: LanguageModel
    /** Custo informado pelo Go nas respostas da geração (custo de tabela = `list_cost`). */
    meter: OpencodeGoMeter
    /** Chave do chaveiro que respondeu por último na geração (`null` = `.env`): o consumo é atribuído a ela. */
    currentKeyId: () => string | null
}

/** Modelo pronto para a AI SDK, pela API declarada no catálogo do Go (sem catálogo: Chat Completions). */
export async function createOpencodeGoModel(modelId: string, signal?: AbortSignal): Promise<OpencodeGoModel> {
    let pending: AiStepCost | null = null
    const meter: OpencodeGoMeter = {
        take() {
            const value = pending
            pending = null
            return value
        },
    }
    const keys = createKeyFailoverFetch({
        order: await requireAiProviderKeyOrder("opencode-go"),
        label: LABEL,
        baseFetch: opencodeGoFetch(`crm-${randomUUID()}`, (cost) => {
            pending = addStepCost(pending, cost)
        }),
        // As rotas Messages e Generate Content usam o cabeçalho da própria SDK; o Go exige também o Bearer.
        applyKey: (headers, key) => headers.set("Authorization", `Bearer ${key.apiKey}`),
    })
    const currentKeyId = () => keys.current().id
    const catalog = await catalogForGeneration(signal)
    const raw = catalog?.find((item) => item.id === modelId)
    if (!raw) log().warn({ model: modelId, catalog: catalog !== null }, "[opencode-go] modelo sem rota no catálogo; usando Chat Completions")
    const { api, baseURL } = opencodeGoRoute(raw)
    const common = { apiKey: keys.initialApiKey, baseURL, fetch: keys.fetch }
    if (api === "responses") {
        const { createOpenAI } = await import("@ai-sdk/openai")
        return { model: createOpenAI(common).responses(modelId), meter, currentKeyId }
    }
    if (api === "messages") {
        const { createAnthropic } = await import("@ai-sdk/anthropic")
        return { model: createAnthropic(common)(modelId), meter, currentKeyId }
    }
    if (api === "generate-content") {
        const { createGoogleGenerativeAI } = await import("@ai-sdk/google")
        return { model: createGoogleGenerativeAI(common)(modelId), meter, currentKeyId }
    }
    const { createOpenAI } = await import("@ai-sdk/openai")
    return { model: createOpenAI({ ...common, name: "opencodeGo" }).chat(modelId), meter, currentKeyId }
}
