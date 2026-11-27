import type { ModelMessage, PrepareStepFunction, StopCondition, ToolChoice, ToolSet } from "ai"
import { loggerFor } from "@/lib/logger"
import { AiProviderError, describeAiError } from "./errors"
import { classifyAiFailure, runWithAiFallback, type AiAttempt, type AiFailureKind, type AiModelChoice } from "./fallback"
import { keysExhaustedFrom } from "./key-rotation"
import { getAiProvider, type AiProviderDef, type AiProviderId } from "./providers"
import { callCostFields } from "./pricing/record"
import { recordAiUsage as recordUsage } from "./usage"

/**
 * Geração pela Vercel AI SDK — SOMENTE servidor. Ponto único dos usos de IA do CRM (Agente
 * Vendedor, Resumo, Classificador): prepara o modelo do provedor escolhido (com o rodízio das chaves
 * em uso do chaveiro), aplica o tempo-limite, registra o consumo (sem conteúdo), troca para o fallback
 * configurado quando o principal falha no provedor e nunca deixa vazar a mensagem crua do provedor.
 */

export interface AiModelSettings {
    provider: AiProviderId
    model: string
    variant?: string | null
    temperature?: number | null
    maxOutputTokens?: number | null
    /** Provedores/modelos de reserva, tentados em ordem quando o anterior falha no provedor. */
    fallbacks?: readonly AiModelChoice[] | null
}

export interface AiGenerateRequest<TOOLS extends ToolSet = ToolSet> extends AiModelSettings {
    instructions: string
    prompt?: string
    messages?: ModelMessage[]
    tools?: TOOLS
    toolChoice?: ToolChoice<TOOLS>
    stopWhen?: StopCondition<TOOLS> | StopCondition<TOOLS>[]
    /** Ajuste por passo do laço de ferramentas (ex.: forçar a primeira ferramenta). */
    prepareStep?: PrepareStepFunction<TOOLS>
    /** Tempo-limite de CADA tentativa (padrão 30 s): cada fallback tem o próprio prazo. */
    timeoutMs?: number
    /** Novas tentativas da AI SDK em falhas transitórias (padrão 0: quem chama decide). */
    maxRetries?: number
    signal?: AbortSignal
    /** O fallback só assume se esta condição valer no momento da troca (ex.: sem ferramenta com efeito executada). */
    canFallback?: () => boolean
    /** Avisado antes de cada tentativa de fallback (ex.: limpar o estado da tentativa anterior). */
    onFallback?: () => void
    /** Chamada feita em nome de um fallback de outra camada (ex.: transcrição): o consumo sai marcado. */
    markFallback?: boolean
    /** Uso (feature) e empresa, para o painel de consumo. */
    usage: { feature: string; companyId?: string | null }
    /** Tokens de cada tentativa concluída (ex.: consumo por execução do Agente Garimpeiro). */
    onUsage?: (usage: { inputTokens: number; outputTokens: number }) => void
}

export type AiGenerateResult = { ok: true; text: string; durationMs: number; usedFallback: boolean } | { ok: false; error: string; failure: AiFailureKind; durationMs: number; usedFallback: boolean }

const DEFAULT_TIMEOUT_MS = 30_000

/** Texto que substitui anexos que o modelo de reserva não lê (imagem ou áudio). */
export const UNSUPPORTED_ATTACHMENT_TEXT = "(anexo não lido pelo modelo de reserva)"

/** Troca por texto as partes de arquivo/imagem que o provedor não entende (ex.: fallback sem visão). */
export function adaptMessagesFor(def: Pick<AiProviderDef, "supportsImage" | "supportsAudio" | "supportsFiles">, messages: ModelMessage[]): ModelMessage[] {
    const unsupported = (part: { type: string; mediaType?: string }) => {
        if (part.type === "image") return !def.supportsImage
        if (part.type !== "file") return false
        const media = part.mediaType ?? ""
        if (media.startsWith("image/")) return !def.supportsImage
        if (media.startsWith("audio/")) return !def.supportsAudio
        return !def.supportsFiles
    }
    return messages.map((message) => {
        if (message.role !== "user" || typeof message.content === "string") return message
        if (!message.content.some((part) => unsupported(part as { type: string; mediaType?: string }))) return message
        return { ...message, content: message.content.map((part) => (unsupported(part as { type: string; mediaType?: string }) ? { type: "text" as const, text: UNSUPPORTED_ATTACHMENT_TEXT } : part)) }
    })
}

async function attemptGenerate<TOOLS extends ToolSet>(request: AiGenerateRequest<TOOLS>, choice: AiModelChoice, isFallback: boolean): Promise<AiAttempt<string> & { durationMs: number }> {
    const startedAt = Date.now()
    const log = loggerFor({ module: "ai", feature: request.usage.feature, ...(request.usage.companyId ? { companyId: request.usage.companyId } : {}) })
    const def = getAiProvider(choice.provider)
    const markFallback = isFallback || request.markFallback === true
    if (!def.supportsTextGeneration) return { ok: false, error: `${def.name} decide de forma estruturada e não gera texto: escolha outro provedor`, failure: "provider", durationMs: 0 }
    if (request.tools && !def.supportsTools) return { ok: false, error: `${def.name} não executa as ferramentas do CRM: escolha outro provedor`, failure: "provider", durationMs: 0 }
    let dispose: (() => Promise<void>) | null = null
    // O rodízio troca de chave durante a geração: o `apiKeyId` é lido na hora de registrar o consumo.
    let prepared: { readonly apiKeyId: string | null } | null = null
    try {
        // A SDK e os clientes dos provedores entram sob demanda: importá-los no topo custa ~400 ms
        // em TODO módulo que alcança a geração (inclusive testes que nunca chamam a IA).
        const [{ generateText }, { prepareLanguageModel }] = await Promise.all([import("ai"), import("./provider-clients")])
        const timeout = AbortSignal.timeout(request.timeoutMs ?? DEFAULT_TIMEOUT_MS)
        const abortSignal = request.signal ? AbortSignal.any([timeout, request.signal]) : timeout
        const model = await prepareLanguageModel(choice.provider, choice.model, choice.variant, abortSignal)
        prepared = model
        dispose = model.dispose
        const sampling = def.supportsSampling
            ? {
                  ...(request.temperature != null ? { temperature: request.temperature } : {}),
                  ...(request.maxOutputTokens != null ? { maxOutputTokens: request.maxOutputTokens } : {}),
              }
            : {}
        const common = {
            model: model.model,
            instructions: request.instructions,
            abortSignal,
            maxRetries: request.maxRetries ?? 0,
            providerOptions: model.providerOptions,
            ...(model.reasoning ? { reasoning: model.reasoning } : {}),
            ...sampling,
            ...(request.tools ? { tools: request.tools, toolChoice: request.toolChoice, stopWhen: request.stopWhen, ...(request.prepareStep ? { prepareStep: request.prepareStep } : {}) } : {}),
        }
        const result = request.messages ? await generateText({ ...common, messages: isFallback ? adaptMessagesFor(def, request.messages) : request.messages }) : await generateText({ ...common, prompt: request.prompt ?? "" })
        const durationMs = Date.now() - startedAt
        const costUsd = model.readCost ? model.readCost(result) : null
        // Custo de tabela por etapa e o informado pelo Go, lidos agora (o rodízio pode ter trocado de chave no meio).
        const cost = await callCostFields({ provider: choice.provider, model: choice.model, startedAt: new Date(startedAt), steps: result.steps, totalUsage: result.totalUsage, goCost: model.readBilling?.() ?? null })
        await recordUsage({ feature: request.usage.feature, companyId: request.usage.companyId, provider: choice.provider, model: choice.model, apiKeyId: model.apiKeyId, fallback: markFallback, ok: true, error: null, durationMs, usage: result.totalUsage, costUsd, startedAt: new Date(startedAt), ...cost })
        request.onUsage?.({ inputTokens: result.totalUsage?.inputTokens ?? 0, outputTokens: result.totalUsage?.outputTokens ?? 0 })
        return { ok: true, value: result.text, durationMs }
    } catch (error) {
        const durationMs = Date.now() - startedAt
        const message = error instanceof AiProviderError ? error.message : describeAiError(error)
        // O detalhe do provedor vai só para o log (sem o conteúdo da conversa).
        log.warn({ provider: choice.provider, model: choice.model, fallback: isFallback, err: error instanceof Error ? error.message : String(error) }, "[ai] Falha na geração")
        const exhausted = keysExhaustedFrom(error)
        const apiKeyId = exhausted ? exhausted.lastKeyId : (prepared?.apiKeyId ?? null)
        await recordUsage({ feature: request.usage.feature, companyId: request.usage.companyId, provider: choice.provider, model: choice.model, apiKeyId, fallback: markFallback, ok: false, error: message, durationMs, startedAt: new Date(startedAt) })
        return { ok: false, error: message, failure: classifyAiFailure(error, request.signal), durationMs }
    } finally {
        await dispose?.().catch(() => undefined)
    }
}

/** Gera uma resposta (com ou sem ferramentas). Nunca lança: falhas viram `{ ok: false }`. */
export async function generateAi<TOOLS extends ToolSet = ToolSet>(request: AiGenerateRequest<TOOLS>): Promise<AiGenerateResult> {
    let durationMs = 0
    const log = loggerFor({ module: "ai", feature: request.usage.feature, ...(request.usage.companyId ? { companyId: request.usage.companyId } : {}) })
    const result = await runWithAiFallback<string>(
        { provider: request.provider, model: request.model, variant: request.variant },
        request.fallbacks,
        async (choice, index) => {
            const attempt = await attemptGenerate(request, choice, index > 0)
            durationMs += attempt.durationMs
            return attempt
        },
        {
            canFallback: request.canFallback,
            onSwitch: ({ from, to, reason, index }) => {
                request.onFallback?.()
                log.warn({ from: `${from.provider}/${from.model}`, to: `${to.provider}/${to.model}`, index, reason }, "[ai] Tentativa falhou: usando o próximo provedor de reserva")
            },
        },
    )
    return result.ok ? { ok: true, text: result.value, durationMs, usedFallback: result.usedFallback } : { ok: false, error: result.error, failure: result.failure, durationMs, usedFallback: result.usedFallback }
}
