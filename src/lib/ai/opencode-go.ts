import type { LanguageModel } from "ai"
import { randomUUID } from "node:crypto"
import { debugFetch, integrationDebug } from "@/lib/integrations/debug"
import { loggerFor } from "@/lib/logger"
import { requireAiProviderKey } from "./api-keys"
import { AiProviderError } from "./errors"
import { OPENCODE_GO_API_URL, OPENCODE_GO_USER_AGENT, opencodeGoRoute, opencodeGoStatusMessage, toOpencodeGoModels, type OpencodeGoRawModel } from "./opencode-go-models"
import type { AiModelDto } from "./providers"

/**
 * OpenCode Go — SOMENTE servidor (adaptado do My Tasks). Inferência pela API do gateway do Go com a
 * chave da assinatura (`oc_sk_…`, chave em uso do chaveiro), sem sessão do OpenCode. Cada modelo é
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

async function loadCatalog(signal?: AbortSignal, fresh = false): Promise<OpencodeGoRawModel[]> {
    if (!fresh && catalogCache && Date.now() - catalogCache.at < CATALOG_CACHE_MS) return catalogCache.list
    const { apiKey } = await requireAiProviderKey("opencode-go")
    let res: Response
    try {
        res = await debugFetch(integrationDebug("ai_opencode_go"), LABEL, `${OPENCODE_GO_API_URL}/models`, {
            headers: { Authorization: `Bearer ${apiKey}`, "User-Agent": OPENCODE_GO_USER_AGENT, Accept: "application/json" },
            cache: "no-store",
            signal,
        })
    } catch (error) {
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

export async function listOpencodeGoModels(signal?: AbortSignal): Promise<AiModelDto[]> {
    return toOpencodeGoModels(await loadCatalog(signal, true))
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
export async function verifyOpencodeGoKey(signal?: AbortSignal): Promise<void> {
    const { apiKey } = await requireAiProviderKey("opencode-go")
    let res: Response
    try {
        res = await debugFetch(integrationDebug("ai_opencode_go"), LABEL, `${OPENCODE_GO_API_URL}/chat/completions`, {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "User-Agent": OPENCODE_GO_USER_AGENT, "x-opencode-session": `crm-probe-${randomUUID()}` },
            body: JSON.stringify({ model: OPENCODE_GO_PROBE_MODEL, messages: [{ role: "user", content: "." }], max_tokens: 1 }),
            cache: "no-store",
            signal,
        })
    } catch (error) {
        throw networkError(error)
    }
    if (res.status === 401) throw new AiProviderError(opencodeGoStatusMessage(401)!)
    if (res.status >= 500) throw new AiProviderError(`O OpenCode Go respondeu HTTP ${res.status} ao conferir a chave`)
}

/** `fetch` das SDKs: cabeçalhos exigidos pelo Go e debug sem o corpo (prompts). */
function opencodeGoFetch(apiKey: string, session: string): typeof fetch {
    const debug = integrationDebug("ai_opencode_go")
    return async (input, init) => {
        const headers = new Headers(init?.headers)
        headers.set("Authorization", `Bearer ${apiKey}`)
        headers.set("User-Agent", OPENCODE_GO_USER_AGENT)
        headers.set("x-opencode-session", session)
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
        const startedAt = Date.now()
        // O debug registra método, URL e cabeçalhos mascarados, nunca o corpo (prompts da conversa).
        debug.request(`${LABEL}: ${init?.method ?? "GET"} ${url}`, { headers: Object.fromEntries(headers.entries()), body: "(corpo omitido)" })
        try {
            const response = await fetch(url, { ...init, headers })
            debug.response(`${LABEL}: HTTP ${response.status} em ${Date.now() - startedAt} ms`, { status: response.status })
            return response
        } catch (error) {
            debug.error(`${LABEL}: falha de rede após ${Date.now() - startedAt} ms`, error, { url })
            throw error
        }
    }
}

/** Modelo pronto para a AI SDK, pela API declarada no catálogo do Go (sem catálogo: Chat Completions). */
export async function createOpencodeGoModel(modelId: string, signal?: AbortSignal): Promise<{ model: LanguageModel; apiKeyId: string | null }> {
    const { apiKey, apiKeyId } = await requireAiProviderKey("opencode-go")
    const fetchImpl = opencodeGoFetch(apiKey, `crm-${randomUUID()}`)
    const catalog = await catalogForGeneration(signal)
    const raw = catalog?.find((item) => item.id === modelId)
    if (!raw) log().warn({ model: modelId, catalog: catalog !== null }, "[opencode-go] modelo sem rota no catálogo; usando Chat Completions")
    const { api, baseURL } = opencodeGoRoute(raw)
    const common = { apiKey, baseURL, fetch: fetchImpl }
    if (api === "responses") {
        const { createOpenAI } = await import("@ai-sdk/openai")
        return { model: createOpenAI(common).responses(modelId), apiKeyId }
    }
    if (api === "messages") {
        const { createAnthropic } = await import("@ai-sdk/anthropic")
        return { model: createAnthropic(common)(modelId), apiKeyId }
    }
    if (api === "generate-content") {
        const { createGoogleGenerativeAI } = await import("@ai-sdk/google")
        return { model: createGoogleGenerativeAI(common)(modelId), apiKeyId }
    }
    const { createOpenAI } = await import("@ai-sdk/openai")
    return { model: createOpenAI({ ...common, name: "opencodeGo" }).chat(modelId), apiKeyId }
}
