import { dynamicTool, isStepCount, jsonSchema, streamText, type JSONSchema7, type ModelMessage, type ToolSet } from "ai"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DomainError } from "@/lib/auth/company-route"
import { getAuthContext, findActiveCompanyBySlug } from "@/lib/auth/server"
import { runWithAgentPrincipal } from "@/lib/auth/token-principal-store"
import { recordAiUsage } from "@/lib/ai/usage"
import { callCostFields } from "@/lib/ai/pricing/record"
import type { StepLike } from "@/lib/ai/pricing/call"
import { getAiProvider } from "@/lib/ai/providers"
import { classifyAiFailure, sameModelChoice, type AiModelChoice } from "@/lib/ai/fallback"
import { stepsCost } from "@/lib/ai/generate"
import { aiEndUserOf, prepareLanguageModel, type PreparedModel } from "@/lib/ai/model"
import { runModelChain } from "@nandobfer/integracoes/ia/agents"
import { loggerFor } from "@/lib/logger"
import { maskSecrets } from "@/features/mcp/tools/define"
import {
    AssistantMessage,
    AssistantSession,
    type IAssistantHistoryCut,
    type IAssistantMessage,
    type IAssistantPart,
    type IAssistantPromptState,
    type IAssistantSession,
    type IAssistantToolPart,
    type IAssistantToolStats,
} from "@/lib/db/models/Assistant"
import { availabilityOf, loadAiFeature } from "@/features/ai/server/settings"
import { fallbackChoices, type AssistantFeatureSettings } from "@/features/ai/schemas"
import {
    ASSISTANT_ABORT_GRACE_MS,
    ASSISTANT_CONDUCT_RULES,
    ASSISTANT_DEFAULT_TOOL_LOADING,
    ASSISTANT_FEATURE,
    type AssistantToolLoadingMode,
    ASSISTANT_LANGUAGE_RULES,
    ASSISTANT_SCREEN_RULES,
    ASSISTANT_TOOL_EXECUTE,
    ASSISTANT_TURN_HEARTBEAT_MS,
    ASSISTANT_TURN_TIMEOUT_MS,
} from "../constants"
import type { AuthContext } from "@/lib/auth/context"
import { screenContextBlock } from "@/features/guides/services/screen-highlight"
import type { ScreenContext } from "@/features/guides/types"
import { screenToolsFor } from "./screen-tools"
import { createAssistantDynamicTurn, turnToolSchema, type AssistantDynamicTurn } from "./dynamic-tools"
import { errorCodeOfToolText, stepLabelOf } from "../friendly"
import { buildHistory, planHistoryCut, withReasoningPolicy, withTurnContext, type StoredTurnMessages } from "../history"
import { partsText } from "../live-message"
import { skillsCatalogBlock } from "../skills"
import type { AssistantConfirmationDto, AssistantFileRef, AssistantMessageStatus } from "../types"
import { requestConfirmation } from "./confirmations"
import { assistantMemoryContext } from "./memory"
import { comparePromptState, frozenMemoryOf, promptHashes, shouldReloadMemories, type PromptChange } from "./prompt-state"
import { publishSessionUpdated, toMessageDto, toSessionDto } from "./sessions"
import { refreshSessionTitle } from "./titler"
import { createStepRecorder } from "./turn-metrics"
import { appToolsFor, mcpToolsFor, memoryToolsFor, principalOf, scopedAuthFor, skillToolsFor, type McpTurn, type TurnIdentity, type TurnTool } from "./turn-tools"
import { launchDetachedTurn, registerTurn, subscribeTurn, type TurnHandle } from "./turn-hub"

/**
 * Turno do Agente Assistente (ZC-20; AI SDK `streamText`, como o runner do Agente Opex). O turno roda SOLTO no
 * processo (ZC-55), independente da conexão: a requisição de envio só assina o stream NDJSON do hub
 * (`turn-hub.ts`), e fechar o chat, recarregar ou perder a conexão não interrompe a resposta. Só o "Parar"
 * (`POST …/stop`) e o teto técnico de 240 s abortam; parar fecha o turno depois de uma folga curta, mesmo que o
 * provedor ignore o abort. Reserva (fallback) só antes de qualquer texto ou ferramenta.
 *
 * Cache de prompt (ZC-91): o começo do prompt fica idêntico de um turno para o outro — lista de ferramentas fixa
 * (ferramenta-proxy no modo sob demanda), instruções estáveis (memórias congeladas na conversa), histórico que só cresce
 * no fim (corte em blocos) e a nota de contexto gravada na mensagem da pessoa exatamente como foi enviada.
 */

const log = loggerFor({ module: "assistant" })
const MAX_STEPS = 25

export const CONFIRMATION_INSTRUCTION =
    "A ação NÃO foi executada: aguarda a pessoa clicar em Confirmar ou Cancelar no chat. Diga em uma frase o que será feito e encerre a resposta."

export interface TurnRequest {
    identity: TurnIdentity
    /** Texto exibido como mensagem da pessoa. */
    text: string
    /** Conteúdo enviado ao modelo (padrão: o texto). */
    modelText?: string
    kind: "message" | "confirmation"
    /** Id do balão otimista da tela (só nas mensagens digitadas). */
    clientMessageId?: string | null
    /**
     * Tela aberta no navegador (ZC-24): elementos destacáveis visíveis e o guia/passo à vista. Nas conversas é lida só
     * pelas ferramentas de tela (ZC-91); nas sessões de guia o bloco do guia vai com a mensagem.
     */
    tela?: ScreenContext | null
}

export async function loadAssistantSettings(): Promise<AssistantFeatureSettings> {
    return (await loadAiFeature("assistant")).settings
}

/** Ligado e com provedor/modelo utilizáveis (principal ou reserva). */
export async function assertAssistantAvailable(settings: AssistantFeatureSettings): Promise<void> {
    const availability = await availabilityOf("assistant", settings)
    if (!availability.available) throw new DomainError(409, "O assistente não está disponível no momento.", "ASSISTANT_UNAVAILABLE")
}

interface InstructionContext {
    personName: string
    companyName: string | null
    companySlug: string | null
    memories: string
    skills: { name: string; description: string }[]
}

/** Componentes das instruções (cada um com o seu hash na métrica de estabilidade, ZC-91). */
export function instructionParts(settings: Pick<AssistantFeatureSettings, "instructions" | "displayName">, context: InstructionContext) {
    const scope = context.companyName
        ? `Empresa aberta no CRM: ${context.companyName} (${context.companySlug}). As ferramentas de empresa usam esta empresa quando você não informar outra.`
        : "A pessoa está fora de um CRM (início, perfil ou administração): nas ferramentas de empresa, use a última empresa acessada ou pergunte qual empresa."
    return {
        base: [`Seu nome é ${settings.displayName}.`, settings.instructions, "", ASSISTANT_LANGUAGE_RULES, "", ASSISTANT_SCREEN_RULES, "", ASSISTANT_CONDUCT_RULES, ""].join("\n"),
        empresa: [`Pessoa que conversa com você: ${context.personName}. ${scope}`, "Você age como esta pessoa, com as permissões dela: só use as ferramentas disponíveis neste turno."].join("\n"),
        memorias: context.memories.trim() ? `## Memórias e instruções permanentes\n${context.memories.trim()}` : "",
        skills: skillsCatalogBlock(context.skills),
    }
}

/** Prompt de sistema: estável durante a conversa (a data e a hora vão gravadas no fim da mensagem da pessoa). */
export function instructionsFor(settings: Pick<AssistantFeatureSettings, "instructions" | "displayName">, context: InstructionContext): string {
    const parts = instructionParts(settings, context)
    return [parts.base, parts.empresa, parts.memorias, parts.skills].filter(Boolean).join("\n")
}

function nowContext(): string {
    const now = new Date()
    const local = now.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "full", timeStyle: "short" })
    return `Contexto do turno: agora é ${local} (America/Sao_Paulo).`
}

function parseModelMessages(json: string): unknown[] {
    try {
        const parsed: unknown = JSON.parse(json)
        return Array.isArray(parsed) ? parsed : []
    } catch {
        return []
    }
}

async function loadStoredTurns(sessionId: Types.ObjectId): Promise<StoredTurnMessages[]> {
    const stored = await AssistantMessage.find({ sessionId }).sort({ seq: 1 }).select({ seq: 1, role: 1, modelMessages: 1, model: 1 }).lean<Pick<IAssistantMessage, "seq" | "role" | "modelMessages" | "model">[]>()
    return stored.map((item, index) => ({
        seq: typeof item.seq === "number" ? item.seq : index,
        role: item.role,
        modelMessages: parseModelMessages(item.modelMessages),
        // `provedor/modelo` gravado na resposta: o provedor decide se o raciocínio dela é reenviado.
        provider: typeof item.model === "string" && item.model ? item.model.split("/")[0]! : null,
    }))
}

const numberOrNull = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null)

/**
 * Mensagem da pessoa como vai ao modelo (ZC-91): o texto e a nota do turno (data e hora; nas sessões de guia, o guia e a
 * tela). É gravada assim, para chegar igual nos turnos seguintes.
 */
export function userModelMessage(text: string, options: { guide: boolean; tela?: ScreenContext | null }): unknown {
    const context = [nowContext(), options.guide ? screenContextBlock(options.tela) : ""].filter(Boolean).join("\n")
    return withTurnContext([{ role: "user", content: text }], context)[0]
}

/** Reserva a conversa (um turno por vez, atômico) e grava a mensagem da pessoa. */
async function claimSession(request: TurnRequest) {
    const { identity } = request
    await dbConnect()
    const now = new Date()
    const claimed = await AssistantSession.findOneAndUpdate(
        { _id: new Types.ObjectId(identity.sessionId), userId: new Types.ObjectId(identity.userId), status: { $ne: "running" } },
        { $set: { status: "running", turnStartedAt: now, turnHeartbeatAt: now, stopRequestedAt: null, lastError: null, lastMessageAt: now }, $inc: { nextSeq: 2, messageCount: 2 } },
        { new: false },
    ).lean<IAssistantSession>()
    if (!claimed) {
        const exists = await AssistantSession.exists({ _id: new Types.ObjectId(identity.sessionId), userId: new Types.ObjectId(identity.userId) })
        if (!exists) throw new DomainError(404, "Conversa não encontrada", "NOT_FOUND")
        throw new DomainError(409, "O assistente ainda está respondendo nesta conversa.", "ASSISTANT_SESSION_BUSY")
    }
    const userDoc = await AssistantMessage.create({
        sessionId: claimed._id,
        userId: new Types.ObjectId(identity.userId),
        seq: claimed.nextSeq,
        role: "user",
        kind: request.kind,
        text: request.text,
        clientMessageId: request.clientMessageId ?? null,
        parts: [],
        modelMessages: JSON.stringify([userModelMessage(request.modelText ?? request.text, { guide: claimed.tipo === "guia", tela: request.tela })]),
        status: "complete",
    })
    return { claimed, userDoc: userDoc.toObject() as IAssistantMessage }
}

/**
 * Começa o turno e devolve o stream NDJSON (assinatura do hub). Erros de antes do turno (indisponível, ocupado,
 * conversa alheia) sobem como `DomainError` (a rota responde o status); os de dentro do turno viram `turn-end` com o
 * código. O perfil de quem conversa é lido AQUI, ainda na requisição; o turno em si roda solto do processo.
 */
export async function startTurn(input: TurnRequest): Promise<ReadableStream<Uint8Array>> {
    const settings = await loadAssistantSettings()
    const request: TurnRequest = { ...input, identity: { ...input.identity, displayName: input.identity.displayName || settings.displayName } }
    await assertAssistantAvailable(settings)
    const auth = await getAuthContext()
    const { claimed, userDoc } = await claimSession(request)
    const { identity } = request
    const assistantId = new Types.ObjectId()
    const turn = registerTurn(identity.sessionId)
    const stream = subscribeTurn(identity.sessionId)!
    turn.publish({ type: "user-message", message: toMessageDto(userDoc) })
    turn.publish({ type: "turn-start", messageId: String(assistantId), startedAt: new Date().toISOString() })
    await publishSessionUpdated(identity.userId, identity.sessionId)
    const state: TurnState = {
        sessionId: claimed._id,
        summary: claimed.summary ?? "",
        seq: claimed.nextSeq + 1,
        assistantId,
        historyCut: claimed.historyCut ?? null,
        promptState: claimed.promptState ?? null,
    }
    launchDetachedTurn(
        async () => {
            const stopHeartbeat = startHeartbeat(claimed._id, turn)
            try {
                await runWithAgentPrincipal(principalOf(identity), () => executeTurn(request, settings, auth, state, turn))
                const session = await AssistantSession.findById(claimed._id).lean()
                if (session) turn.publish({ type: "session", session: toSessionDto(session) })
            } finally {
                stopHeartbeat()
                turn.finish()
            }
        },
        async (error) => {
            log.error({ err: error, sessionId: identity.sessionId }, "[assistant] falha no turno solto")
            await AssistantSession.updateOne({ _id: claimed._id, status: "running" }, { $set: { status: "error", lastError: "generic", turnStartedAt: null, turnHeartbeatAt: null, stopRequestedAt: null } })
            await publishSessionUpdated(identity.userId, identity.sessionId)
        },
    )
    return stream
}

/**
 * Batimento do turno (`turnHeartbeatAt`): prova que há processo vivo e, na mesma escrita, lê o "Parar" pedido por
 * outra instância (`stopRequestedAt`).
 */
export function startHeartbeat(sessionId: Types.ObjectId, turn: Pick<TurnHandle, "abort">): () => void {
    const beat = setInterval(() => {
        void AssistantSession.findOneAndUpdate({ _id: sessionId, status: "running" }, { $set: { turnHeartbeatAt: new Date() } }, { projection: { stopRequestedAt: 1 } })
            .lean<{ stopRequestedAt?: Date | null } | null>()
            .then((doc) => {
                if (doc?.stopRequestedAt) turn.abort()
            })
            .catch((error: unknown) => log.warn({ err: error, sessionId: String(sessionId) }, "[assistant] falha no batimento do turno"))
    }, ASSISTANT_TURN_HEARTBEAT_MS)
    beat.unref?.()
    return () => clearInterval(beat)
}

interface TurnState {
    sessionId: Types.ObjectId
    /** Resumo da conversa (lista de conversas): copiado para o corte do histórico quando há corte. */
    summary: string
    seq: number
    assistantId: Types.ObjectId
    /** Corte do histórico gravado na sessão (ZC-91). */
    historyCut: IAssistantHistoryCut | null
    /** Estado das instruções do turno anterior (ZC-91). */
    promptState: IAssistantPromptState | null
}

interface TurnMetrics {
    mcpCalls: number
    toolCount: number
    steps: ReturnType<ReturnType<typeof createStepRecorder>["steps"]>
    preparoMs: number | null
    corteHistorico: boolean
    change: PromptChange | null
}

async function executeTurn(request: TurnRequest, settings: AssistantFeatureSettings, auth: AuthContext, state: TurnState, turn: TurnHandle): Promise<void> {
    const { identity } = request
    const emit = turn.publish
    const stop = turn.signal
    const startedAt = Date.now()
    const timeout = AbortSignal.timeout(ASSISTANT_TURN_TIMEOUT_MS)
    // Só o "Parar" e o teto técnico abortam: a conexão de quem pediu não entra aqui (ZC-55).
    const signal = AbortSignal.any([stop, timeout])
    const parts: IAssistantPart[] = []
    let errorCode: string | null = null
    let aborted = false
    let responseMessages: unknown[] | null = null
    let usage: IAssistantMessage["usage"] = null
    let mcp: McpTurn | null = null
    let usedModel: AiModelChoice | null = null
    const mode: AssistantToolLoadingMode = settings.toolLoading ?? ASSISTANT_DEFAULT_TOOL_LOADING
    let dynamicTurn: AssistantDynamicTurn | null = null
    let nextPromptState: IAssistantPromptState | null = null
    const metrics: TurnMetrics = { mcpCalls: 0, toolCount: 0, steps: [], preparoMs: null, corteHistorico: false, change: null }
    const textOfParts = () => partsText(parts as { type: string; text?: string }[])

    try {
        const scoped = await scopedAuthFor(auth, identity.companySlug)
        const company = identity.companySlug ? await findActiveCompanyBySlug(identity.companySlug) : null
        // Histórico em blocos (ZC-91): o corte só muda quando o orçamento enche; entre cortes, só cresce no fim.
        const stored = await loadStoredTurns(state.sessionId)
        const planned = planHistoryCut(stored, state.historyCut, state.summary)
        metrics.corteHistorico = planned.changed
        if (planned.changed) await AssistantSession.updateOne({ _id: state.sessionId }, { $set: { historyCut: planned.cut } })
        const reloadMemories = shouldReloadMemories(state.promptState, identity.companyId, planned.changed)
        const [memory, skills] = await Promise.all([
            reloadMemories
                ? assistantMemoryContext(identity.userId, identity.companyId).then((read) => frozenMemoryOf(state.promptState, identity.companyId, read))
                : Promise.resolve({ memoryBlock: state.promptState!.memoryBlock, memoryOk: true }),
            skillToolsFor(settings),
        ])
        const { memoryBlock } = memory
        // Sob demanda (ZC-88), o MCP externo só conecta quando uma ferramenta dele é chamada; no `full`, como antes.
        mcp = await mcpToolsFor(
            scoped.roles.map((role) => role.id),
            identity,
            { eager: mode === "full", signal },
        )
        const screen = screenToolsFor(settings, identity, request.tela ?? null, (action) => emit({ type: "client-action", action }))
        const tools: TurnTool[] = [...appToolsFor(scoped, settings, identity), ...memoryToolsFor(settings, identity), ...skills.tools, ...screen]
        const names = new Set(tools.map((tool) => tool.name))
        tools.push(...mcp.tools.filter((tool) => !names.has(tool.name)))
        // JSON Schema pela regra única do MCP (antes, o Zod cru ia ao `streamText`, e um `z.coerce.date()` derrubava o
        // turno inteiro). Uma ferramenta sem conversão fica fora do turno com log; o turno segue. No modo sob demanda a
        // conversão só acontece para o núcleo e para o que a busca ou a proxy tocar, nunca para o catálogo inteiro.
        const broken = new Set<string>()
        const schemaOf = (tool: TurnTool): Record<string, unknown> | null => {
            if (broken.has(tool.name)) return null
            try {
                return turnToolSchema(tool)
            } catch (error) {
                broken.add(tool.name)
                log.error({ err: error, tool: tool.name, sessionId: identity.sessionId }, "[assistant] ferramenta fora do turno: schema de entrada sem conversão")
                return null
            }
        }
        if (mode === "dynamic") {
            dynamicTurn = createAssistantDynamicTurn({ tools, servers: mcp.servers, settings, screenPath: request.tela?.caminho ?? null, schemaOf })
        }
        // Lista FIXA (ZC-91): no `dynamic`, núcleo + busca + proxy, na mesma ordem em toda etapa e em todo turno.
        const offered = dynamicTurn ? [...tools, ...dynamicTurn.metaTools].filter((tool) => dynamicTurn!.coreNames.includes(tool.name)).sort((a, b) => dynamicTurn!.coreNames.indexOf(a.name) - dynamicTurn!.coreNames.indexOf(b.name)) : tools
        const exposed = offered.filter((tool) => schemaOf(tool) !== null)
        const byName = new Map(exposed.map((tool) => [tool.name, tool]))
        const codes = new Map<string, string | null>()
        const confirmations = new Map<string, AssistantConfirmationDto>()
        const durations = new Map<string, number>()
        const arquivos = new Map<string, AssistantFileRef>()
        // Caminho ÚNICO de execução: chamada nativa e chamada pela proxy (ferramenta real, entrada real).
        const runTurnTool = async (tool: TurnTool, args: Record<string, unknown>, toolCallId: string): Promise<unknown> => {
            const begun = Date.now()
            if (tool.group === "mcp") metrics.mcpCalls++
            try {
                if (tool.confirms) {
                    const origin = mcp?.origins.get(tool.name)
                    const confirmation = await requestConfirmation(identity, String(state.assistantId), tool, args, toolCallId, origin)
                    confirmations.set(toolCallId, confirmation)
                    codes.set(toolCallId, null)
                    return { status: "confirmation_required", summary: confirmation.summary, instruction: CONFIRMATION_INSTRUCTION }
                }
                const result = await tool.run(args)
                if (result.arquivo) arquivos.set(toolCallId, result.arquivo)
                codes.set(toolCallId, result.ok ? null : (result.code ?? errorCodeOfToolText(result.text)))
                return result.ok ? result.text : { erro: result.text }
            } finally {
                durations.set(toolCallId, Date.now() - begun)
            }
        }
        const toolSet: ToolSet = {}
        for (const tool of exposed) {
            toolSet[tool.name] = dynamicTool({
                description: tool.description,
                // Preguiçoso: lido quando a ferramenta vai ao provedor (já convertido e guardado acima).
                inputSchema: jsonSchema(() => turnToolSchema(tool) as JSONSchema7),
                execute: async (input: unknown, options) => {
                    const args = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
                    if (dynamicTurn && tool.name === ASSISTANT_TOOL_EXECUTE) {
                        const call = dynamicTurn.prepareCall(args)
                        if (!call.ok) {
                            codes.set(options.toolCallId, call.code)
                            durations.set(options.toolCallId, 0)
                            return call.output
                        }
                        return runTurnTool(call.tool, call.args, options.toolCallId)
                    }
                    return runTurnTool(tool, args, options.toolCallId)
                },
            })
        }
        metrics.toolCount = Object.keys(toolSet).length
        const parts0 = instructionParts(settings, { personName: auth.user.nome ?? "", companyName: company?.nome ?? null, companySlug: identity.companySlug, memories: memoryBlock, skills: skills.catalog })
        const catalog = dynamicTurn?.promptBlock ?? ""
        const instructions = [[parts0.base, parts0.empresa, parts0.memorias, parts0.skills].filter(Boolean).join("\n"), catalog].filter(Boolean).join("\n\n")
        const toolsSignature = exposed.map((tool) => JSON.stringify([tool.name, tool.description, turnToolSchema(tool)])).join("\n")
        const hashes = promptHashes({ ...parts0, catalogo: catalog, ferramentas: toolsSignature })
        metrics.change = comparePromptState(state.promptState, hashes)
        nextPromptState = { hashes, memoryBlock, memoryCompanyId: identity.companyId, memoryOk: memory.memoryOk }
        // Histórico por provedor da tentativa: o raciocínio passado só é reenviado ao mesmo provedor que o gerou.
        const historyFor = (provider: string) => buildHistory(withReasoningPolicy(stored, provider), planned.cut) as ModelMessage[]
        const choices: AiModelChoice[] = [{ provider: settings.provider!, model: settings.model!, variant: settings.variant }]
        // Reservas na ordem da lista: só as que executam ferramentas, sem repetir o principal nem outro item.
        for (const candidate of fallbackChoices(settings.fallbacks)) {
            if (getAiProvider(candidate.provider).supportsTools && !choices.some((choice) => sameModelChoice(choice, candidate))) choices.push(candidate)
        }

        // Corrente de modelos do core de agentes da biblioteca (ZC-75): a reserva só assume na falha do provedor, antes de
        // qualquer texto ou ferramenta e sem cancelamento.
        const attemptTurn = async (choice: AiModelChoice, index: number) => {
            let emitted = false
            let failed: unknown = null
            let costUsd: number | null = null
            let steps: StepLike[] | null = null
            usedModel = choice
            const attemptStart = Date.now()
            const recorder = createStepRecorder()
            let prepared: PreparedModel | null = null
            try {
                prepared = await prepareLanguageModel(choice.provider, choice.model, choice.variant, signal, aiEndUserOf(identity.companyId), `zaturno-assistente-${identity.sessionId}`)
                const def = getAiProvider(choice.provider)
                if (metrics.preparoMs == null) metrics.preparoMs = Date.now() - startedAt
                const result = streamText({
                    model: prepared.model,
                    instructions,
                    messages: historyFor(choice.provider),
                    // Início da etapa: antes da chamada ao provedor (o `start-step` só chega com o 1º trecho).
                    onLanguageModelCallStart: () => recorder.markCallStart(),
                    tools: toolSet,
                    stopWhen: isStepCount(MAX_STEPS),
                    abortSignal: signal,
                    maxRetries: 0,
                    providerOptions: prepared.providerOptions,
                    ...(prepared.reasoning ? { reasoning: prepared.reasoning } : {}),
                    ...(def.supportsSampling ? { ...(settings.temperature != null ? { temperature: settings.temperature } : {}), ...(settings.maxOutputTokens != null ? { maxOutputTokens: settings.maxOutputTokens } : {}) } : {}),
                })
                const loop = (async () => {
                    for await (const part of result.fullStream) {
                        recorder.onPart(part as Parameters<typeof recorder.onPart>[0])
                        switch (part.type) {
                            case "text-delta":
                                if (!part.text) break
                                emitted = true
                                appendText(parts, part.text)
                                emit({ type: "text-delta", text: part.text })
                                break
                            case "tool-call": {
                                emitted = true
                                const step = toolStepOf(part.toolName, part.input, byName, dynamicTurn)
                                parts.push({ type: "tool", id: part.toolCallId, ...step, state: "running", output: null, error: null, errorCode: null, confirmation: null, durationMs: null })
                                emit({ type: "step-start", id: part.toolCallId, label: step.label })
                                break
                            }
                            case "tool-result": {
                                const code = codes.get(part.toolCallId) ?? null
                                const confirmation = confirmations.get(part.toolCallId) ?? null
                                const arquivo = arquivos.get(part.toolCallId) ?? null
                                updateTool(parts, part.toolCallId, { state: code ? "error" : "done", output: safeJson(part.output), errorCode: code, error: code ? safeJson(part.output) : null, confirmation, durationMs: durations.get(part.toolCallId) ?? null, arquivo })
                                emit({ type: "step-end", id: part.toolCallId, state: code ? "error" : "done", errorCode: code, confirmation, arquivo })
                                break
                            }
                            case "tool-error":
                                updateTool(parts, part.toolCallId, { state: "error", error: String(part.error instanceof Error ? part.error.message : part.error), errorCode: "ERRO", durationMs: durations.get(part.toolCallId) ?? null })
                                emit({ type: "step-end", id: part.toolCallId, state: "error", errorCode: "ERRO", confirmation: null })
                                break
                            case "error":
                                failed = part.error
                                break
                            case "abort":
                                aborted = true
                                break
                            case "finish":
                                usage = { inputTokens: numberOrNull(part.totalUsage.inputTokens), outputTokens: numberOrNull(part.totalUsage.outputTokens), totalTokens: numberOrNull(part.totalUsage.totalTokens) }
                                break
                        }
                    }
                    if (!failed && !aborted) {
                        responseMessages = (await result.responseMessages) as unknown[]
                        // Custo real informado pelo provedor (Vercel AI Gateway), somado das etapas; sem custo, fica `null`.
                        const resolvedSteps = await Promise.resolve(result.steps).catch(() => undefined)
                        steps = resolvedSteps ? [...resolvedSteps] : null
                    }
                })()
                // Parar/tempo-limite: fecha o turno depois de uma folga, mesmo que o provedor ignore o abort.
                await Promise.race([loop, abortedAfterGrace(signal)])
                if (signal.aborted) aborted = true
            } catch (error) {
                if (signal.aborted) aborted = true
                else failed = error
            } finally {
                await prepared?.dispose().catch(() => undefined)
                // Etapas da tentativa que respondeu (a última): a métrica é da resposta, não das falhas da reserva.
                metrics.steps = recorder.steps()
            }
            const durationMs = Date.now() - attemptStart
            const failureKind = failed ? classifyAiFailure(failed, stop) : null
            // Custo informado pelo provedor nas etapas (Vercel AI Gateway; OpenCode Go com o detalhe da cota).
            const reported = prepared ? stepsCost(prepared.takeStepCost, steps) : null
            costUsd = reported?.costUsd ?? null
            // Custo de tabela (por etapa) e o informado pelo Go, lidos agora; tentativa sem tokens não tem custo.
            const cost = steps || usage ? await callCostFields({ provider: choice.provider, model: choice.model, startedAt: new Date(attemptStart), steps, totalUsage: usage, goCost: reported }) : null
            await recordAiUsage({
                feature: ASSISTANT_FEATURE,
                companyId: identity.companyId,
                provider: choice.provider,
                model: choice.model,
                apiKeyId: prepared?.apiKeyId ?? null,
                fallback: index > 0,
                ok: !failed && !aborted,
                error: failed ? "Falha do provedor de IA" : null,
                durationMs,
                costUsd,
                startedAt: new Date(attemptStart),
                // Casa o consumo com a resposta no relatório (ZC-91), sem heurística de horário.
                turnRef: String(state.assistantId),
                ...(usage ? { usage } : {}),
                ...(cost ?? {}),
            })
            if (failed) log.warn({ sessionId: identity.sessionId, provider: choice.provider, model: choice.model, err: failed instanceof Error ? failed.message : String(failed) }, "[assistant] falha no turno")
            return { failed: failed !== null, retryable: failed !== null && failureKind === "provider" && !emitted && !aborted }
        }
        const chain = await runModelChain(choices, attemptTurn, {
            signal,
            // Reserva: só falha do provedor, antes de qualquer texto ou ferramenta.
            shouldFallback: (result) => result.retryable,
        })
        if (chain.result.failed) errorCode = "provider"
        if (aborted) errorCode = timeout.aborted && !stop.aborted ? "timeout" : "interrupted"
    } catch (error) {
        if (signal.aborted) {
            aborted = true
            errorCode = timeout.aborted && !stop.aborted ? "timeout" : "interrupted"
        } else {
            errorCode = error instanceof DomainError && error.status === 404 ? "notFound" : "generic"
            log.error({ err: error, sessionId: identity.sessionId }, "[assistant] falha ao preparar o turno")
        }
    } finally {
        await mcp?.close().catch(() => undefined)
    }

    const status: AssistantMessageStatus = aborted ? "interrupted" : errorCode ? "error" : "complete"
    for (const part of parts) if (part.type === "tool" && part.state === "running") Object.assign(part, { state: "error", errorCode: "interrupted" })
    const text = textOfParts()
    const fallbackMessages = [{ role: "assistant", content: text || (status === "complete" ? "(sem resposta)" : "(resposta interrompida)") }]
    const toolStats = turnToolStats(mode, dynamicTurn, metrics)
    // Só números e códigos (ZC-88/ZC-91): nunca nomes de ferramentas, entradas, saídas ou texto do prompt.
    log.info({ sessionId: identity.sessionId, status, ...toolStats }, "[assistant] métricas do turno")
    try {
        await AssistantMessage.create({
            _id: state.assistantId,
            sessionId: state.sessionId,
            userId: new Types.ObjectId(identity.userId),
            seq: state.seq,
            role: "assistant",
            kind: "message",
            text,
            parts,
            modelMessages: JSON.stringify(responseMessages ?? fallbackMessages),
            status,
            errorCode: status === "complete" ? null : errorCode,
            usage,
            durationMs: Date.now() - startedAt,
            model: usedModel ? `${(usedModel as AiModelChoice).provider}/${(usedModel as AiModelChoice).model}` : null,
            toolStats,
        })
        const pending = parts.some((part) => part.type === "tool" && part.confirmation?.status === "pending")
        await AssistantSession.updateOne(
            { _id: state.sessionId },
            {
                $set: {
                    status: status === "error" ? "error" : pending ? "awaiting_confirmation" : "idle",
                    lastError: status === "error" ? errorCode : null,
                    turnStartedAt: null,
                    turnHeartbeatAt: null,
                    stopRequestedAt: null,
                    lastMessageAt: new Date(),
                    // Instruções deste turno (hashes e memórias congeladas), comparadas no próximo.
                    ...(nextPromptState ? { promptState: nextPromptState } : {}),
                },
            },
        )
    } catch (error) {
        log.error({ err: error, sessionId: identity.sessionId }, "[assistant] falha ao gravar o turno")
        await AssistantSession.updateOne({ _id: state.sessionId }, { $set: { status: "error", lastError: "generic", turnStartedAt: null, turnHeartbeatAt: null, stopRequestedAt: null } }).catch(() => undefined)
    }
    emit({ type: "turn-end", messageId: String(state.assistantId), status, errorCode: status === "complete" ? null : errorCode })
    await publishSessionUpdated(identity.userId, identity.sessionId)
    if (status === "complete" || text) {
        await refreshSessionTitle(identity.sessionId, identity.userId, identity.companyId, settings, { userText: request.text, assistantText: text }).catch((error: unknown) => log.warn({ err: error, sessionId: identity.sessionId }, "[assistant] falha no título"))
    }
}

/**
 * Passo do chat de uma chamada (ZC-91): na proxy, o passo é o da ferramenta REAL (nome, grupo, rótulo e entrada
 * mascarada por ela), nunca "ferramenta_executar". Nome que não resolve fica com o rótulo genérico e sem a entrada.
 */
export function toolStepOf(toolName: string, input: unknown, byName: ReadonlyMap<string, TurnTool>, dynamicTurn: Pick<AssistantDynamicTurn, "resolve"> | null): Pick<IAssistantToolPart, "name" | "group" | "label" | "input"> {
    if (dynamicTurn && toolName === ASSISTANT_TOOL_EXECUTE) {
        const call = (input && typeof input === "object" ? input : {}) as { nome?: unknown; entrada?: unknown }
        const real = dynamicTurn.resolve(call.nome)
        if (real) return { name: real.name, group: real.group, label: real.label, input: safeJson(maskSecrets(real, call.entrada ?? {})) }
        return { name: toolName, group: "ferramentas", label: stepLabelOf({ name: toolName, group: "ferramentas", risk: "read" }), input: null }
    }
    const tool = byName.get(toolName)
    return { name: toolName, group: tool?.group ?? "", label: tool?.label ?? "Trabalhando no seu pedido", input: safeJson(maskSecrets(tool, input)) }
}

/** Contagens do turno (log e `assistant_messages.toolStats`): só números e códigos de motivo. */
export function turnToolStats(mode: AssistantToolLoadingMode, dynamicTurn: Pick<AssistantDynamicTurn, "metrics"> | null, metrics: TurnMetrics): IAssistantToolStats {
    const proxy = dynamicTurn?.metrics() ?? { buscas: 0, execucoes: 0, execucoesInvalidas: 0 }
    return {
        modo: mode,
        etapas: metrics.steps.length,
        ferramentasPorEtapa: metrics.steps.map(() => metrics.toolCount),
        tokensEntradaPorEtapa: metrics.steps.map((step) => step.entrada ?? 0),
        buscas: proxy.buscas,
        execucoes: proxy.execucoes,
        execucoesInvalidas: proxy.execucoesInvalidas,
        chamadasMcpExterno: metrics.mcpCalls,
        etapasDetalhe: metrics.steps,
        preparoMs: metrics.preparoMs,
        corteHistorico: metrics.corteHistorico,
        instrucoesMudaram: metrics.change?.instrucoesMudaram ?? false,
        ferramentasMudaram: metrics.change?.ferramentasMudaram ?? false,
        motivosMudanca: metrics.change?.motivosMudanca ?? [],
    }
}

function abortedAfterGrace(signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
        const onAbort = () => setTimeout(resolve, ASSISTANT_ABORT_GRACE_MS)
        if (signal.aborted) onAbort()
        else signal.addEventListener("abort", onAbort, { once: true })
    })
}

function appendText(parts: IAssistantPart[], text: string) {
    const last = parts.at(-1)
    if (last && last.type === "text") last.text += text
    else parts.push({ type: "text", text })
}

function updateTool(parts: IAssistantPart[], id: string, patch: Partial<IAssistantToolPart>) {
    const part = parts.find((item): item is IAssistantToolPart => item.type === "tool" && item.id === id)
    if (part) Object.assign(part, patch)
}

function safeJson(value: unknown): string | null {
    if (value === undefined) return null
    try {
        const text = typeof value === "string" ? value : JSON.stringify(value)
        return text.length > 6000 ? `${text.slice(0, 6000)}…` : text
    } catch {
        return null
    }
}
