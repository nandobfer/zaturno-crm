import type { ModelMessage, PrepareStepFunction, StopCondition, ToolChoice, ToolSet } from "ai"
import { loggerFor } from "@/lib/logger"
import { addStepCost, type AiStepCost } from "@nandobfer/integracoes/modules/integrations/ia/ai/provider-cost"
import { AiProviderError, describeAiError, keysExhaustedFrom } from "./errors"
import { classifyAiFailure, isTransientAiFailure, runWithAiFallback, type AiAttempt, type AiFailureKind, type AiModelChoice } from "./fallback"
import { getAiProvider, type AiProviderDef, type AiProviderId } from "./providers"
import { callCostFields, type CallCostFields } from "./pricing/record"
import type { TokenBreakdown } from "./pricing/types"
import { tokensFromUsage, type SdkStepUsage } from "./pricing/usage"
import { recordAiUsage as recordUsage } from "./usage"

/**
 * Geração pela Vercel AI SDK — SOMENTE servidor. Ponto único dos usos de IA do CRM (Agente
 * Vendedor, Resumo, Classificador): o modelo do provedor escolhido vem do módulo `/ia` da biblioteca (`prepareModel`,
 * com o rodízio das chaves do chaveiro; ZC-75); aqui ficam as mensagens com anexos, as ferramentas, o tempo-limite, o
 * registro do consumo (sem conteúdo), a troca para a reserva quando o principal falha no provedor e a mensagem
 * amigável (nunca a crua do provedor).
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
    /** Uso (feature) e empresa, para o painel de consumo; a empresa também é o usuário final da IA (ZC-84, `aiEndUserOf`). */
    usage: { feature: string; companyId?: string | null }
    /** Tokens de cada tentativa concluída (ex.: consumo por execução do Agente Garimpeiro). */
    onUsage?: (usage: { inputTokens: number; outputTokens: number }) => void
    /**
     * Rastro técnico de CADA tentativa (principal e reservas), com os passos do laço de ferramentas completos (ZC-70: log
     * do Simulador). Opcional; um observador que lança nunca afeta a geração.
     */
    onAttempt?: (attempt: AiAttemptTrace) => void
    /**
     * Avisado no início de CADA tentativa (principal = índice 0, depois as reservas na ordem), antes de chamar o modelo:
     * quem precisa do provedor/modelo da tentativa em andamento (ex.: busca nativa do Agente Garimpeiro) lê aqui.
     */
    onAttemptStart?: (choice: AiModelChoice, index: number) => void
    /** Passos completos da tentativa que respondeu (ex.: evidência das ferramentas executadas pelo provedor, ZC-85). */
    onSteps?: (steps: readonly unknown[]) => void
}

export interface AiAttemptStepTrace {
    /** `durationMs`: tempo da execução da ferramenta no CRM (`null` = não medido). */
    ferramentas: Array<{ nome: string; entrada: unknown; saida: unknown; durationMs: number | null }>
    texto: string
    finishReason: string | null
    tokens: TokenBreakdown
}

export interface AiAttemptTrace {
    provider: AiProviderId
    model: string
    variant: string | null
    reserva: boolean
    ok: boolean
    erro: string | null
    falha: AiFailureKind | null
    durationMs: number
    tokens: TokenBreakdown | null
    costUsd: number | null
    custo: CallCostFields | null
    passos: AiAttemptStepTrace[]
}

interface LooseStep {
    text?: string
    finishReason?: string
    usage?: SdkStepUsage
    toolCalls?: ReadonlyArray<{ toolCallId?: string; toolName?: string; input?: unknown }>
    toolResults?: ReadonlyArray<{ toolCallId?: string; toolName?: string; output?: unknown }>
}

/** Passos da SDK → rastro (cada chamada de ferramenta com o resultado e a duração do mesmo `toolCallId`). */
export function stepsTrace(steps: readonly unknown[] | null | undefined, durations?: ReadonlyMap<string, number>): AiAttemptStepTrace[] {
    return (steps ?? []).map((raw) => {
        const step = raw as LooseStep
        const results = step.toolResults ?? []
        return {
            ferramentas: (step.toolCalls ?? []).map((call) => ({
                nome: call.toolName ?? "",
                entrada: call.input ?? null,
                saida: results.find((result) => result.toolCallId === call.toolCallId)?.output ?? null,
                durationMs: call.toolCallId ? (durations?.get(call.toolCallId) ?? null) : null,
            })),
            texto: step.text ?? "",
            finishReason: step.finishReason ?? null,
            tokens: tokensFromUsage(step.usage),
        }
    })
}

type AnyExecute = (input: unknown, options: { toolCallId?: string } & Record<string, unknown>) => unknown

/**
 * Ferramentas com a duração de cada execução medida por `toolCallId` (só com `onAttempt`). O retorno passa como veio:
 * promessa é aguardada sem alterar valor nem erro; qualquer outro retorno (ex.: iterável) sai na hora.
 */
function timedTools<TOOLS extends ToolSet>(tools: TOOLS, durations: Map<string, number>): TOOLS {
    const out: Record<string, unknown> = {}
    for (const [name, tool] of Object.entries(tools)) {
        const original = (tool as { execute?: AnyExecute }).execute
        if (typeof original !== "function") {
            out[name] = tool
            continue
        }
        const execute: AnyExecute = (input, options) => {
            const started = Date.now()
            const done = () => {
                if (options?.toolCallId) durations.set(options.toolCallId, Date.now() - started)
            }
            const value = original(input, options)
            if (value && typeof (value as PromiseLike<unknown>).then === "function") {
                return (value as Promise<unknown>).then(
                    (resolved) => {
                        done()
                        return resolved
                    },
                    (error: unknown) => {
                        done()
                        throw error
                    },
                )
            }
            done()
            return value
        }
        out[name] = { ...tool, execute }
    }
    return out as TOOLS
}

function notifyAttempt(onAttempt: ((attempt: AiAttemptTrace) => void) | undefined, attempt: AiAttemptTrace) {
    if (!onAttempt) return
    try {
        onAttempt(attempt)
    } catch {
        // Observador (log do Simulador) nunca derruba a geração.
    }
}

/** Custo informado pelo provedor somado entre as etapas (`takeStepCost` do modelo preparado); `null` = nenhum. */
export function stepsCost(takeStepCost: (providerMetadata: unknown) => AiStepCost | null, steps: readonly { providerMetadata?: unknown }[] | null | undefined): AiStepCost | null {
    let total: AiStepCost | null = null
    for (const step of steps ?? []) total = addStepCost(total, takeStepCost(step.providerMetadata))
    // Sem etapas (ou o medidor guarda tudo para a primeira leitura): uma leitura sem metadados ainda colhe o medido.
    if (!steps?.length) total = addStepCost(total, takeStepCost(undefined))
    return total
}

/** Fonte da web citada pelo modelo (ferramentas nativas de busca/leitura do provedor). */
export interface AiSource {
    url: string
    titulo: string | null
}

export type AiGenerateResult = { ok: true; text: string; sources: AiSource[]; durationMs: number; usedFallback: boolean } | {
          ok: false
          error: string
          failure: AiFailureKind
          /** Falha passageira do provedor (rede, 5xx, 408, tempo-limite da tentativa), pela forma estruturada do erro (ZC-85). */
          transient: boolean
          durationMs: number
          usedFallback: boolean
      }

/** Fontes do tipo URL da resposta (sem repetir o endereço); outras formas de fonte ficam de fora. */
export function urlSources(sources: readonly unknown[] | null | undefined): AiSource[] {
    const seen = new Set<string>()
    const out: AiSource[] = []
    for (const item of sources ?? []) {
        const source = item as { sourceType?: string; url?: unknown; title?: unknown }
        if (source.sourceType !== "url" || typeof source.url !== "string" || seen.has(source.url)) continue
        seen.add(source.url)
        out.push({ url: source.url, titulo: typeof source.title === "string" && source.title ? source.title : null })
    }
    return out
}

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

async function attemptGenerate<TOOLS extends ToolSet>(request: AiGenerateRequest<TOOLS>, choice: AiModelChoice, isFallback: boolean): Promise<AiAttempt<{ text: string; sources: AiSource[] }> & { durationMs: number }> {
    const startedAt = Date.now()
    const log = loggerFor({ module: "ai", feature: request.usage.feature, ...(request.usage.companyId ? { companyId: request.usage.companyId } : {}) })
    const def = getAiProvider(choice.provider)
    const markFallback = isFallback || request.markFallback === true
    const base = { provider: choice.provider, model: choice.model, variant: choice.variant ?? null, reserva: isFallback }
    const refuse = (error: string) => {
        notifyAttempt(request.onAttempt, { ...base, ok: false, erro: error, falha: "provider", durationMs: 0, tokens: null, costUsd: null, custo: null, passos: [] })
        return { ok: false as const, error, failure: "provider" as const, durationMs: 0 }
    }
    if (!def.supportsTextGeneration) return refuse(`${def.name} decide de forma estruturada e não gera texto: escolha outro provedor`)
    if (request.tools && !def.supportsTools) return refuse(`${def.name} não executa as ferramentas do CRM: escolha outro provedor`)
    let dispose: (() => Promise<void>) | null = null
    // O rodízio troca de chave durante a geração: o `apiKeyId` é lido na hora de registrar o consumo.
    let prepared: { readonly apiKeyId: string | null } | null = null
    try {
        // A SDK e os clientes dos provedores entram sob demanda: importá-los no topo custa ~400 ms
        // em TODO módulo que alcança a geração (inclusive testes que nunca chamam a IA).
        const [{ generateText }, { prepareLanguageModel, aiEndUserOf }] = await Promise.all([import("ai"), import("./model")])
        const timeout = AbortSignal.timeout(request.timeoutMs ?? DEFAULT_TIMEOUT_MS)
        const abortSignal = request.signal ? AbortSignal.any([timeout, request.signal]) : timeout
        const model = await prepareLanguageModel(choice.provider, choice.model, choice.variant, abortSignal, aiEndUserOf(request.usage.companyId))
        prepared = model
        dispose = model.dispose
        const sampling = def.supportsSampling
            ? {
                  ...(request.temperature != null ? { temperature: request.temperature } : {}),
                  ...(request.maxOutputTokens != null ? { maxOutputTokens: request.maxOutputTokens } : {}),
              }
            : {}
        const toolDurations = new Map<string, number>()
        const tools = request.tools && request.onAttempt ? timedTools(request.tools, toolDurations) : request.tools
        const common = {
            model: model.model,
            instructions: request.instructions,
            abortSignal,
            maxRetries: request.maxRetries ?? 0,
            providerOptions: model.providerOptions,
            ...(model.reasoning ? { reasoning: model.reasoning } : {}),
            ...sampling,
            ...(tools ? { tools, toolChoice: request.toolChoice, stopWhen: request.stopWhen, ...(request.prepareStep ? { prepareStep: request.prepareStep } : {}) } : {}),
        }
        const result = request.messages ? await generateText({ ...common, messages: isFallback ? adaptMessagesFor(def, request.messages) : request.messages }) : await generateText({ ...common, prompt: request.prompt ?? "" })
        const durationMs = Date.now() - startedAt
        // Custo informado pelo provedor em cada etapa (Vercel AI Gateway: cobrado; OpenCode Go: cobrado + cota e o detalhe).
        const reported = stepsCost(model.takeStepCost, result.steps)
        const costUsd = reported?.costUsd ?? null
        // Custo de tabela por etapa e o informado pelo Go, lidos agora (o rodízio pode ter trocado de chave no meio).
        const cost = await callCostFields({ provider: choice.provider, model: choice.model, startedAt: new Date(startedAt), steps: result.steps, totalUsage: result.totalUsage, goCost: reported })
        await recordUsage({ feature: request.usage.feature, companyId: request.usage.companyId, provider: choice.provider, model: choice.model, apiKeyId: model.apiKeyId, fallback: markFallback, ok: true, error: null, durationMs, usage: result.totalUsage, costUsd, startedAt: new Date(startedAt), ...cost })
        request.onUsage?.({ inputTokens: result.totalUsage?.inputTokens ?? 0, outputTokens: result.totalUsage?.outputTokens ?? 0 })
        try {
            request.onSteps?.(result.steps ?? [])
        } catch {
            // Um observador que lança nunca afeta a geração.
        }
        if (request.onAttempt) {
            let passos: AiAttemptStepTrace[] = []
            try {
                passos = stepsTrace(result.steps, toolDurations)
            } catch {
                passos = []
            }
            notifyAttempt(request.onAttempt, { ...base, ok: true, erro: null, falha: null, durationMs, tokens: tokensFromUsage(result.totalUsage), costUsd: cost.costUsd !== undefined ? cost.costUsd : (costUsd ?? null), custo: cost, passos })
        }
        return { ok: true, value: { text: result.text, sources: urlSources(result.sources) }, durationMs }
    } catch (error) {
        const durationMs = Date.now() - startedAt
        const message = error instanceof AiProviderError ? error.message : describeAiError(error)
        // O detalhe do provedor vai só para o log (sem o conteúdo da conversa).
        log.warn({ provider: choice.provider, model: choice.model, fallback: isFallback, err: error instanceof Error ? error.message : String(error) }, "[ai] Falha na geração")
        const exhausted = keysExhaustedFrom(error)
        const apiKeyId = exhausted ? exhausted.lastKeyId : (prepared?.apiKeyId ?? null)
        await recordUsage({ feature: request.usage.feature, companyId: request.usage.companyId, provider: choice.provider, model: choice.model, apiKeyId, fallback: markFallback, ok: false, error: message, durationMs, startedAt: new Date(startedAt) })
        const failure = classifyAiFailure(error, request.signal)
        notifyAttempt(request.onAttempt, { ...base, ok: false, erro: message, falha: failure, durationMs, tokens: null, costUsd: null, custo: null, passos: [] })
        return { ok: false, error: message, failure, transient: isTransientAiFailure(error, request.signal), durationMs }
    } finally {
        await dispose?.().catch(() => undefined)
    }
}

/** Gera uma resposta (com ou sem ferramentas). Nunca lança: falhas viram `{ ok: false }`. */
export async function generateAi<TOOLS extends ToolSet = ToolSet>(request: AiGenerateRequest<TOOLS>): Promise<AiGenerateResult> {
    let durationMs = 0
    const log = loggerFor({ module: "ai", feature: request.usage.feature, ...(request.usage.companyId ? { companyId: request.usage.companyId } : {}) })
    const result = await runWithAiFallback<{ text: string; sources: AiSource[] }>(
        { provider: request.provider, model: request.model, variant: request.variant },
        request.fallbacks,
        async (choice, index) => {
            try {
                request.onAttemptStart?.(choice, index)
            } catch {
                // Um observador que lança nunca afeta a geração.
            }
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
    return result.ok ? { ok: true, text: result.value.text, sources: result.value.sources, durationMs, usedFallback: result.usedFallback } : { ok: false, error: result.error, failure: result.failure, transient: result.transient === true, durationMs, usedFallback: result.usedFallback }
}
