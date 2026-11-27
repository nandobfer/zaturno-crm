import { createAnthropic } from "@ai-sdk/anthropic"
import { createDeepSeek } from "@ai-sdk/deepseek"
import { createGoogleGenerativeAI } from "@ai-sdk/google"
import { createOpenAI } from "@ai-sdk/openai"
import type { LanguageModel, TranscriptionModel } from "ai"
import { getIntegrationConfig } from "@/lib/integrations/config"
import { debugFetch, integrationDebug } from "@/lib/integrations/debug"
import type { IntegrationId } from "@/lib/integrations/catalog"
import { createKeyFailoverFetch, fetchWithKeyFailover, requireAiProviderKeyOrder, type AiProviderKey } from "./api-keys"
import { AiProviderError } from "./errors"
import { isCommandCodeReasoningLevel } from "./command-code-models"
import { listJevModels } from "./jev"
import { isOpencodeGoReasoningLevel, type OpencodeGoReasoningLevel } from "./opencode-go-models"
import type { AiStepCost } from "./provider-cost"
import { GEMINI_THINKING_LEVELS, OPENAI_REASONING_EFFORTS, getAiProvider, type AiDedicatedTranscriptionProviderId, type AiModelDto, type AiProviderId } from "./providers"
import { gatewayCostOf, isVercelGatewayReasoningLevel } from "./vercel-gateway-models"

/**
 * Clientes dos provedores de IA — SOMENTE servidor. Catálogo de modelos pela REST de cada
 * provedor; geração pela Vercel AI SDK. Nenhuma feature fala com um provedor diretamente: tudo
 * passa por `generate.ts`. As API keys são as chaves EM USO do chaveiro do provedor, em rodízio e com
 * troca para a próxima quando uma falha (`api-keys.ts`).
 */

const OPENAI_URL = "https://api.openai.com/v1"
const ANTHROPIC_URL = "https://api.anthropic.com/v1"
const DEEPSEEK_URL = "https://api.deepseek.com"
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta"

/**
 * GET JSON com o rodízio das chaves (troca em falha). `key` confere só aquela chave (teste por chave).
 */
async function getJson<T>(
    providerId: AiProviderId,
    integrationId: IntegrationId,
    url: string,
    headersOf: (apiKey: string) => Record<string, string>,
    signal?: AbortSignal,
    key?: AiProviderKey,
): Promise<T> {
    const label = getAiProvider(providerId).name
    let res: Response
    try {
        const result = await fetchWithKeyFailover(
            providerId,
            (attempt) => debugFetch(integrationDebug(integrationId), label, url, { headers: { Accept: "application/json", ...headersOf(attempt.apiKey) }, cache: "no-store", signal }),
            { keys: key ? [key] : undefined },
        )
        res = result.response
    } catch (error) {
        if (error instanceof AiProviderError) throw error
        throw new AiProviderError(`Não foi possível conectar ao ${label}: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) throw new AiProviderError(`O ${label} recusou a credencial (HTTP ${res.status})`)
    if (!res.ok) throw new AiProviderError(`O ${label} respondeu HTTP ${res.status}`)
    return (await res.json()) as T
}

/** Modelos do provedor. `key` confere só aquela chave (teste do provedor por chave); sem ele, usa o rodízio. */
export async function listProviderModels(providerId: AiProviderId, signal?: AbortSignal, key?: AiProviderKey): Promise<AiModelDto[]> {
    switch (providerId) {
        case "gemini": {
            const body = await getJson<{ models?: { name: string; displayName?: string; supportedGenerationMethods?: string[]; inputTokenLimit?: number; thinking?: boolean }[] }>(
                providerId,
                "ai_gemini",
                `${GEMINI_URL}/models?pageSize=1000`,
                (apiKey) => ({ "x-goog-api-key": apiKey }),
                signal,
                key,
            )
            return (body.models ?? [])
                .filter((model) => model.supportedGenerationMethods?.includes("generateContent") && /gemini/i.test(model.name) && !/(embedding|image|tts|live)/i.test(model.name))
                .map((model) => ({
                    id: model.name.replace(/^models\//, ""),
                    name: model.displayName ?? model.name.replace(/^models\//, ""),
                    variants: model.thinking ? [...GEMINI_THINKING_LEVELS] : [],
                    group: null,
                    contextWindow: model.inputTokenLimit ?? null,
                }))
                .sort((a, b) => b.id.localeCompare(a.id))
        }
        case "openai": {
            const config = await getIntegrationConfig("ai_openai")
            const base = config.baseUrl?.replace(/\/+$/, "") || OPENAI_URL
            const body = await getJson<{ data?: { id: string }[] }>(providerId, "ai_openai", `${base}/models`, (apiKey) => ({ Authorization: `Bearer ${apiKey}` }), signal, key)
            return (body.data ?? [])
                .filter((model) => /^(gpt|o\d|chatgpt)/i.test(model.id) && !/(audio|realtime|tts|transcribe|image|search|embedding)/i.test(model.id))
                .map((model) => ({ id: model.id, name: model.id, variants: /^(o\d|gpt-5)/i.test(model.id) ? [...OPENAI_REASONING_EFFORTS] : [], group: null, contextWindow: null }))
                .sort((a, b) => b.id.localeCompare(a.id))
        }
        case "anthropic": {
            const body = await getJson<{ data?: { id: string; display_name?: string }[] }>(
                providerId,
                "ai_anthropic",
                `${ANTHROPIC_URL}/models?limit=100`,
                (apiKey) => ({ "x-api-key": apiKey, "anthropic-version": "2023-06-01" }),
                signal,
                key,
            )
            return (body.data ?? []).map((model) => ({ id: model.id, name: model.display_name ?? model.id, variants: [], group: null, contextWindow: null }))
        }
        case "opencode-go": {
            const { listOpencodeGoModels } = await import("./opencode-go")
            return listOpencodeGoModels(signal, key)
        }
        case "deepseek": {
            const body = await getJson<{ data?: { id: string }[] }>(providerId, "ai_deepseek", `${DEEPSEEK_URL}/models`, (apiKey) => ({ Authorization: `Bearer ${apiKey}` }), signal, key)
            return (body.data ?? []).map((model) => ({ id: model.id, name: model.id, variants: [], group: null, contextWindow: null }))
        }
        case "command-code": {
            const { listCommandCodeModels } = await import("./command-code")
            return listCommandCodeModels(signal, key)
        }
        case "vercel-gateway": {
            const { listVercelGatewayModels } = await import("./vercel-gateway")
            return listVercelGatewayModels(signal, key)
        }
        case "jev":
            return listJevModels(signal, key)
    }
}

export interface PreparedModel {
    model: LanguageModel
    providerOptions?: Record<string, Record<string, string | number | boolean | Record<string, string | number | boolean>>>
    /** Esforço de raciocínio pela opção `reasoning` da AI SDK (OpenCode Go, Command Code e Vercel AI Gateway). */
    reasoning?: OpencodeGoReasoningLevel
    /** Custo cobrado (USD) informado pelo provedor no resultado da geração (Vercel AI Gateway); `null` = sem custo informado. */
    readCost?: (result: { steps?: readonly { providerMetadata?: Record<string, unknown> | undefined }[] }) => number | null
    /**
     * OpenCode Go (ZC-63): custo informado nas respostas desde a última leitura (`cost`, `allowance`, `list_cost`), lido
     * na hora de registrar o consumo; `null` = a resposta não informou.
     */
    readBilling?: () => AiStepCost | null
    /**
     * Chave do chaveiro que respondeu por último (`null` = chave do `.env`); o consumo é atribuído a ela.
     * Com o rodízio é um getter: leia no momento de registrar o consumo.
     */
    readonly apiKeyId: string | null
    dispose: () => Promise<void>
}

const noop = async () => {}

/** Rodízio das chaves em uso para a SDK do provedor (Google, OpenAI, Anthropic, DeepSeek). */
async function sdkKeys(providerId: AiProviderId) {
    return createKeyFailoverFetch({ order: await requireAiProviderKeyOrder(providerId), label: getAiProvider(providerId).name })
}

/** Modelo da Vercel AI SDK para uma chamada; descarte com `dispose()` ao terminar. */
export async function prepareLanguageModel(providerId: AiProviderId, modelId: string, variant?: string | null, signal?: AbortSignal): Promise<PreparedModel> {
    switch (providerId) {
        case "gemini": {
            const keys = await sdkKeys(providerId)
            const google = createGoogleGenerativeAI({ apiKey: keys.initialApiKey, fetch: keys.fetch })
            return {
                model: google(modelId),
                providerOptions: variant ? { google: { thinkingConfig: { thinkingLevel: variant, includeThoughts: false } } } : undefined,
                get apiKeyId() {
                    return keys.current().id
                },
                dispose: noop,
            }
        }
        case "openai": {
            const [keys, config] = await Promise.all([sdkKeys(providerId), getIntegrationConfig("ai_openai")])
            const openai = createOpenAI({ apiKey: keys.initialApiKey, fetch: keys.fetch, ...(config.baseUrl ? { baseURL: config.baseUrl } : {}) })
            return {
                model: openai(modelId),
                providerOptions: variant ? { openai: { reasoningEffort: variant } } : undefined,
                get apiKeyId() {
                    return keys.current().id
                },
                dispose: noop,
            }
        }
        case "anthropic": {
            const keys = await sdkKeys(providerId)
            return {
                model: createAnthropic({ apiKey: keys.initialApiKey, fetch: keys.fetch })(modelId),
                get apiKeyId() {
                    return keys.current().id
                },
                dispose: noop,
            }
        }
        case "opencode-go": {
            const { createOpencodeGoModel } = await import("./opencode-go")
            const { model, meter, currentKeyId } = await createOpencodeGoModel(modelId, signal)
            // O esforço vem da lista do próprio modelo; a AI SDK traduz para a API de cada família.
            return {
                model,
                readBilling: () => meter.take(),
                reasoning: variant && isOpencodeGoReasoningLevel(variant) ? variant : undefined,
                get apiKeyId() {
                    return currentKeyId()
                },
                dispose: noop,
            }
        }
        case "deepseek": {
            const keys = await sdkKeys(providerId)
            return {
                model: createDeepSeek({ apiKey: keys.initialApiKey, fetch: keys.fetch })(modelId),
                get apiKeyId() {
                    return keys.current().id
                },
                dispose: noop,
            }
        }
        case "command-code": {
            const { createCommandCodeModel } = await import("./command-code")
            const { model, currentKeyId } = await createCommandCodeModel(modelId, signal)
            return {
                model,
                reasoning: variant && isCommandCodeReasoningLevel(variant) ? variant : undefined,
                get apiKeyId() {
                    return currentKeyId()
                },
                dispose: noop,
            }
        }
        case "vercel-gateway": {
            const { createVercelGatewayModel } = await import("./vercel-gateway")
            const { model, currentKeyId } = await createVercelGatewayModel(modelId)
            return {
                model,
                reasoning: variant && isVercelGatewayReasoningLevel(variant) ? variant : undefined,
                readCost: (result) => gatewayCostOf(result.steps),
                get apiKeyId() {
                    return currentKeyId()
                },
                dispose: noop,
            }
        }
        case "jev":
            throw new AiProviderError("O JEV decide de forma estruturada e não gera texto")
    }
}

export interface PreparedTranscriptionModel {
    model: TranscriptionModel
    providerOptions: Record<string, Record<string, string | string[]>>
    /** Chave que respondeu por último (getter; `null` = `.env`). */
    readonly apiKeyId: string | null
}

/** Modelo de transcrição (speech-to-text) da AI SDK, com as opções do idioma por provedor. */
export async function prepareTranscriptionModel(providerId: AiDedicatedTranscriptionProviderId, modelId: string, language: string): Promise<PreparedTranscriptionModel> {
    switch (providerId) {
        case "gemini": {
            const keys = await sdkKeys(providerId)
            const google = createGoogleGenerativeAI({ apiKey: keys.initialApiKey, fetch: keys.fetch })
            return {
                model: google.transcription(modelId),
                providerOptions: { google: { languageCodes: [language] } },
                get apiKeyId() {
                    return keys.current().id
                },
            }
        }
        case "openai": {
            const [keys, config] = await Promise.all([sdkKeys(providerId), getIntegrationConfig("ai_openai")])
            const openai = createOpenAI({ apiKey: keys.initialApiKey, fetch: keys.fetch, ...(config.baseUrl ? { baseURL: config.baseUrl } : {}) })
            return {
                model: openai.transcription(modelId),
                providerOptions: { openai: { language: language.split("-")[0]! } },
                get apiKeyId() {
                    return keys.current().id
                },
            }
        }
    }
}
