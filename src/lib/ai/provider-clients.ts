import { createAnthropic } from "@ai-sdk/anthropic"
import { createDeepSeek } from "@ai-sdk/deepseek"
import { createGoogleGenerativeAI } from "@ai-sdk/google"
import { createOpenAI } from "@ai-sdk/openai"
import type { LanguageModel, TranscriptionModel } from "ai"
import { getIntegrationConfig } from "@/lib/integrations/config"
import { debugFetch, integrationDebug } from "@/lib/integrations/debug"
import type { IntegrationId } from "@/lib/integrations/catalog"
import { requireAiProviderKey } from "./api-keys"
import { AiProviderError } from "./errors"
import { isCommandCodeReasoningLevel } from "./command-code-models"
import { listJevModels } from "./jev"
import { isOpencodeGoReasoningLevel, type OpencodeGoReasoningLevel } from "./opencode-go-models"
import { GEMINI_THINKING_LEVELS, OPENAI_REASONING_EFFORTS, type AiDedicatedTranscriptionProviderId, type AiModelDto, type AiProviderId } from "./providers"
import { gatewayCostOf, isVercelGatewayReasoningLevel } from "./vercel-gateway-models"

/**
 * Clientes dos provedores de IA — SOMENTE servidor. Catálogo de modelos pela REST de cada
 * provedor; geração pela Vercel AI SDK. Nenhuma feature fala com um provedor diretamente: tudo
 * passa por `generate.ts`. A API key é a chave EM USO do chaveiro do provedor (`api-keys.ts`).
 */

const OPENAI_URL = "https://api.openai.com/v1"
const ANTHROPIC_URL = "https://api.anthropic.com/v1"
const DEEPSEEK_URL = "https://api.deepseek.com"
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta"

async function getJson<T>(integrationId: IntegrationId, label: string, url: string, headers: Record<string, string>, signal?: AbortSignal): Promise<T> {
    let res: Response
    try {
        res = await debugFetch(integrationDebug(integrationId), label, url, { headers: { Accept: "application/json", ...headers }, cache: "no-store", signal })
    } catch (error) {
        throw new AiProviderError(`Não foi possível conectar ao ${label}: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) throw new AiProviderError(`O ${label} recusou a credencial (HTTP ${res.status})`)
    if (!res.ok) throw new AiProviderError(`O ${label} respondeu HTTP ${res.status}`)
    return (await res.json()) as T
}

export async function listProviderModels(providerId: AiProviderId, signal?: AbortSignal): Promise<AiModelDto[]> {
    switch (providerId) {
        case "gemini": {
            const { apiKey } = await requireAiProviderKey(providerId)
            const body = await getJson<{ models?: { name: string; displayName?: string; supportedGenerationMethods?: string[]; inputTokenLimit?: number; thinking?: boolean }[] }>(
                "ai_gemini",
                "Google",
                `${GEMINI_URL}/models?pageSize=1000`,
                { "x-goog-api-key": apiKey },
                signal,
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
            const [{ apiKey }, config] = await Promise.all([requireAiProviderKey(providerId), getIntegrationConfig("ai_openai")])
            const base = config.baseUrl?.replace(/\/+$/, "") || OPENAI_URL
            const body = await getJson<{ data?: { id: string }[] }>("ai_openai", "OpenAI", `${base}/models`, { Authorization: `Bearer ${apiKey}` }, signal)
            return (body.data ?? [])
                .filter((model) => /^(gpt|o\d|chatgpt)/i.test(model.id) && !/(audio|realtime|tts|transcribe|image|search|embedding)/i.test(model.id))
                .map((model) => ({ id: model.id, name: model.id, variants: /^(o\d|gpt-5)/i.test(model.id) ? [...OPENAI_REASONING_EFFORTS] : [], group: null, contextWindow: null }))
                .sort((a, b) => b.id.localeCompare(a.id))
        }
        case "anthropic": {
            const { apiKey } = await requireAiProviderKey(providerId)
            const body = await getJson<{ data?: { id: string; display_name?: string }[] }>(
                "ai_anthropic",
                "Anthropic",
                `${ANTHROPIC_URL}/models?limit=100`,
                { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
                signal,
            )
            return (body.data ?? []).map((model) => ({ id: model.id, name: model.display_name ?? model.id, variants: [], group: null, contextWindow: null }))
        }
        case "opencode-go": {
            const { listOpencodeGoModels } = await import("./opencode-go")
            return listOpencodeGoModels(signal)
        }
        case "deepseek": {
            const { apiKey } = await requireAiProviderKey(providerId)
            const body = await getJson<{ data?: { id: string }[] }>("ai_deepseek", "DeepSeek", `${DEEPSEEK_URL}/models`, { Authorization: `Bearer ${apiKey}` }, signal)
            return (body.data ?? []).map((model) => ({ id: model.id, name: model.id, variants: [], group: null, contextWindow: null }))
        }
        case "command-code": {
            const { listCommandCodeModels } = await import("./command-code")
            return listCommandCodeModels(signal)
        }
        case "vercel-gateway": {
            const { listVercelGatewayModels } = await import("./vercel-gateway")
            return listVercelGatewayModels(signal)
        }
        case "jev":
            return listJevModels(signal)
    }
}

export interface PreparedModel {
    model: LanguageModel
    providerOptions?: Record<string, Record<string, string | number | boolean | Record<string, string | number | boolean>>>
    /** Esforço de raciocínio pela opção `reasoning` da AI SDK (OpenCode Go, Command Code e Vercel AI Gateway). */
    reasoning?: OpencodeGoReasoningLevel
    /** Custo cobrado (USD) informado pelo provedor no resultado da geração (Vercel AI Gateway); `null` = sem custo informado. */
    readCost?: (result: { steps?: readonly { providerMetadata?: Record<string, unknown> | undefined }[] }) => number | null
    /** Chave do chaveiro usada (`null` = chave do `.env`); o consumo é atribuído a ela. */
    apiKeyId: string | null
    dispose: () => Promise<void>
}

const noop = async () => {}

/** Modelo da Vercel AI SDK para uma chamada; descarte com `dispose()` ao terminar. */
export async function prepareLanguageModel(providerId: AiProviderId, modelId: string, variant?: string | null, signal?: AbortSignal): Promise<PreparedModel> {
    switch (providerId) {
        case "gemini": {
            const { apiKey, apiKeyId } = await requireAiProviderKey(providerId)
            const google = createGoogleGenerativeAI({ apiKey })
            return {
                model: google(modelId),
                providerOptions: variant ? { google: { thinkingConfig: { thinkingLevel: variant, includeThoughts: false } } } : undefined,
                apiKeyId,
                dispose: noop,
            }
        }
        case "openai": {
            const [{ apiKey, apiKeyId }, config] = await Promise.all([requireAiProviderKey(providerId), getIntegrationConfig("ai_openai")])
            const openai = createOpenAI({ apiKey, ...(config.baseUrl ? { baseURL: config.baseUrl } : {}) })
            return { model: openai(modelId), providerOptions: variant ? { openai: { reasoningEffort: variant } } : undefined, apiKeyId, dispose: noop }
        }
        case "anthropic": {
            const { apiKey, apiKeyId } = await requireAiProviderKey(providerId)
            return { model: createAnthropic({ apiKey })(modelId), apiKeyId, dispose: noop }
        }
        case "opencode-go": {
            const { createOpencodeGoModel } = await import("./opencode-go")
            const { model, apiKeyId } = await createOpencodeGoModel(modelId, signal)
            // O esforço vem da lista do próprio modelo; a AI SDK traduz para a API de cada família.
            return { model, reasoning: variant && isOpencodeGoReasoningLevel(variant) ? variant : undefined, apiKeyId, dispose: noop }
        }
        case "deepseek": {
            const { apiKey, apiKeyId } = await requireAiProviderKey(providerId)
            return { model: createDeepSeek({ apiKey })(modelId), apiKeyId, dispose: noop }
        }
        case "command-code": {
            const { createCommandCodeModel } = await import("./command-code")
            const { model, apiKeyId } = await createCommandCodeModel(modelId, signal)
            return { model, reasoning: variant && isCommandCodeReasoningLevel(variant) ? variant : undefined, apiKeyId, dispose: noop }
        }
        case "vercel-gateway": {
            const { createVercelGatewayModel } = await import("./vercel-gateway")
            const { model, apiKeyId } = await createVercelGatewayModel(modelId)
            return { model, reasoning: variant && isVercelGatewayReasoningLevel(variant) ? variant : undefined, readCost: (result) => gatewayCostOf(result.steps), apiKeyId, dispose: noop }
        }
        case "jev":
            throw new AiProviderError("O JEV decide de forma estruturada e não gera texto")
    }
}

/** Modelo de transcrição (speech-to-text) da AI SDK, com as opções do idioma por provedor. */
export async function prepareTranscriptionModel(
    providerId: AiDedicatedTranscriptionProviderId,
    modelId: string,
    language: string,
): Promise<{ model: TranscriptionModel; providerOptions: Record<string, Record<string, string | string[]>>; apiKeyId: string | null }> {
    switch (providerId) {
        case "gemini": {
            const { apiKey, apiKeyId } = await requireAiProviderKey(providerId)
            const google = createGoogleGenerativeAI({ apiKey })
            return { model: google.transcription(modelId), providerOptions: { google: { languageCodes: [language] } }, apiKeyId }
        }
        case "openai": {
            const [{ apiKey, apiKeyId }, config] = await Promise.all([requireAiProviderKey(providerId), getIntegrationConfig("ai_openai")])
            const openai = createOpenAI({ apiKey, ...(config.baseUrl ? { baseURL: config.baseUrl } : {}) })
            return { model: openai.transcription(modelId), providerOptions: { openai: { language: language.split("-")[0]! } }, apiKeyId }
        }
    }
}
