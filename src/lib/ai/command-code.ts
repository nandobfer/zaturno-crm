import type { LanguageModel } from "ai"
import { debugFetch, integrationDebug } from "@/lib/integrations/debug"
import { loggerFor } from "@/lib/logger"
import { createKeyFailoverFetch, fetchWithKeyFailover, requireAiProviderKeyOrder, type AiProviderKey } from "./api-keys"
import { COMMAND_CODE_BASE_URL, commandCodeRoute, commandCodeStatusMessage, toCommandCodeModels, type CommandCodeRawModel } from "./command-code-models"
import { AiProviderError } from "./errors"
import type { AiModelDto } from "./providers"

/**
 * Command Code — SOMENTE servidor. Inferência pela Provider API (`api.commandcode.ai/provider/v1`) com a
 * chaves em uso do chaveiro, em rodízio. Cada modelo é chamado pela API que o catálogo declara em `supported_endpoints`
 * (Chat Completions, Responses ou Messages), com a SDK correspondente da Vercel AI SDK.
 */

const LABEL = "Command Code"
const CATALOG_CACHE_MS = 2 * 60_000
/** Limite da consulta ao catálogo no caminho da geração: catálogo lento não segura a chamada. */
export const COMMAND_CODE_CATALOG_TIMEOUT_MS = 5_000
/** Modelo que não existe: a API valida a chave antes do modelo (401 = chave recusada, 400 = aceita), sem gerar nada. */
export const COMMAND_CODE_PROBE_MODEL = "__crm_probe__"

const log = () => loggerFor({ module: "ai", provider: "command-code" })

let catalogCache: { at: number; list: CommandCodeRawModel[] } | null = null

export function clearCommandCodeCatalogCache(): void {
    catalogCache = null
}

function networkError(error: unknown): AiProviderError {
    return new AiProviderError(`Não foi possível conectar ao Command Code: ${error instanceof Error ? error.message : String(error)}`)
}

/** `code` do envelope de erro da API (OpenAI: `error.code`; Anthropic: `error.type`). */
async function errorCode(res: Response): Promise<string | null> {
    try {
        const body = (await res.json()) as { error?: { code?: unknown; type?: unknown } }
        const code = body?.error?.code ?? body?.error?.type
        return typeof code === "string" ? code : null
    } catch {
        return null
    }
}

async function loadCatalog(signal?: AbortSignal, fresh = false, key?: AiProviderKey): Promise<CommandCodeRawModel[]> {
    if (!key && !fresh && catalogCache && Date.now() - catalogCache.at < CATALOG_CACHE_MS) return catalogCache.list
    let res: Response
    try {
        res = (
            await fetchWithKeyFailover(
                "command-code",
                (attempt) =>
                    debugFetch(integrationDebug("ai_command_code"), LABEL, `${COMMAND_CODE_BASE_URL}/models`, {
                        headers: { Authorization: `Bearer ${attempt.apiKey}`, Accept: "application/json" },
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
    if (!res.ok) {
        const known = commandCodeStatusMessage(res.status, await errorCode(res))
        throw new AiProviderError(known ?? `O Command Code respondeu HTTP ${res.status} ao listar os modelos`)
    }
    const body = (await res.json()) as { data?: CommandCodeRawModel[] }
    const list = Array.isArray(body.data) ? body.data : []
    catalogCache = { at: Date.now(), list }
    return list
}

export async function listCommandCodeModels(signal?: AbortSignal, key?: AiProviderKey): Promise<AiModelDto[]> {
    return toCommandCodeModels(await loadCatalog(signal, true, key))
}

/**
 * Catálogo para a geração: limite próprio de poucos segundos. Falhou: usa o último catálogo lido
 * (mesmo vencido), com aviso no log; sem nenhum, `null`. Cancelamento de quem pediu é repassado.
 */
async function catalogForGeneration(signal?: AbortSignal): Promise<CommandCodeRawModel[] | null> {
    const timeout = AbortSignal.timeout(COMMAND_CODE_CATALOG_TIMEOUT_MS)
    try {
        return await loadCatalog(signal ? AbortSignal.any([signal, timeout]) : timeout)
    } catch (error) {
        if (signal?.aborted) throw error
        const reason = error instanceof Error ? error.message : String(error)
        if (catalogCache) {
            log().warn({ err: reason }, "[command-code] catálogo indisponível; usando o último catálogo lido")
            return catalogCache.list
        }
        log().warn({ err: reason }, "[command-code] catálogo indisponível e sem cópia anterior")
        return null
    }
}

/**
 * Confirma a chave (a lista de modelos é pública e não prova nada): um pedido a um modelo inexistente volta
 * 401 com chave inválida e 400 com chave aceita, sem consumir créditos.
 */
export async function verifyCommandCodeKey(signal?: AbortSignal, key?: AiProviderKey): Promise<void> {
    let res: Response
    try {
        res = (
            await fetchWithKeyFailover(
                "command-code",
                (attempt) =>
                    debugFetch(integrationDebug("ai_command_code"), LABEL, `${COMMAND_CODE_BASE_URL}/chat/completions`, {
                        method: "POST",
                        headers: { Authorization: `Bearer ${attempt.apiKey}`, "Content-Type": "application/json" },
                        body: JSON.stringify({ model: COMMAND_CODE_PROBE_MODEL, messages: [{ role: "user", content: "." }], max_tokens: 1 }),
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
    if (res.status === 401 || res.status === 403 || res.status === 429) throw new AiProviderError(commandCodeStatusMessage(res.status, await errorCode(res))!)
    if (res.status >= 500) throw new AiProviderError(`O Command Code respondeu HTTP ${res.status} ao conferir a chave`)
}

/** `fetch` das SDKs: debug sem o corpo (prompts). A chave (`Authorization`) entra pelo rodízio (`createKeyFailoverFetch`), que envolve este `fetch`. */
function commandCodeFetch(): typeof fetch {
    const debug = integrationDebug("ai_command_code")
    return async (input, init) => {
        const headers = new Headers(init?.headers)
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

/** Modelo pronto para a AI SDK, pela API declarada no catálogo (sem catálogo: Chat Completions). */
export async function createCommandCodeModel(modelId: string, signal?: AbortSignal): Promise<{ model: LanguageModel; currentKeyId: () => string | null }> {
    const keys = createKeyFailoverFetch({
        order: await requireAiProviderKeyOrder("command-code"),
        label: LABEL,
        baseFetch: commandCodeFetch(),
        // A rota Messages usa o `x-api-key` da SDK da Anthropic; o Bearer vale em todas as rotas.
        applyKey: (headers, key) => headers.set("Authorization", `Bearer ${key.apiKey}`),
    })
    const currentKeyId = () => keys.current().id
    const catalog = await catalogForGeneration(signal)
    const raw = catalog?.find((item) => item.id === modelId)
    if (!raw) log().warn({ model: modelId, catalog: catalog !== null }, "[command-code] modelo sem rota no catálogo; usando Chat Completions")
    const route = commandCodeRoute(raw)
    // A SDK da Anthropic monta `${baseURL}/messages`: a base é a mesma das outras APIs.
    const common = { apiKey: keys.initialApiKey, baseURL: COMMAND_CODE_BASE_URL, fetch: keys.fetch }
    if (route === "/messages") {
        const { createAnthropic } = await import("@ai-sdk/anthropic")
        return { model: createAnthropic(common)(modelId), currentKeyId }
    }
    const { createOpenAI } = await import("@ai-sdk/openai")
    if (route === "/responses") return { model: createOpenAI(common).responses(modelId), currentKeyId }
    return { model: createOpenAI({ ...common, name: "commandCode" }).chat(modelId), currentKeyId }
}
