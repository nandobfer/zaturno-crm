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
import { toolJsonSchema } from "@/features/mcp/tool-json-schema"
import { maskSecrets } from "@/features/mcp/tools/define"
import { AssistantMessage, AssistantSession, type IAssistantMessage, type IAssistantPart, type IAssistantToolPart, type IAssistantToolStats } from "@/lib/db/models/Assistant"
import { cachedSchema, type LoadedTool } from "@/lib/ai/dynamic-tools"
import { availabilityOf, loadAiFeature } from "@/features/ai/server/settings"
import { fallbackChoices, type AssistantFeatureSettings } from "@/features/ai/schemas"
import { ASSISTANT_ABORT_GRACE_MS, ASSISTANT_DEFAULT_TOOL_LOADING, ASSISTANT_FEATURE, type AssistantToolLoadingMode, ASSISTANT_LANGUAGE_RULES, ASSISTANT_SCREEN_RULES, ASSISTANT_TURN_HEARTBEAT_MS, ASSISTANT_TURN_TIMEOUT_MS } from "../constants"
import type { AuthContext } from "@/lib/auth/context"
import { screenContextBlock } from "@/features/guides/services/screen-highlight"
import type { ScreenContext } from "@/features/guides/types"
import { screenToolsFor } from "./screen-tools"
import { createAssistantDynamicTurn, screenDomainHint, type AssistantDynamicTurn } from "./dynamic-tools"
import { errorCodeOfToolText } from "../friendly"
import { selectHistory, stripPastReasoning, withTurnContext } from "../history"
import { partsText } from "../live-message"
import { skillsCatalogBlock } from "../skills"
import type { AssistantConfirmationDto, AssistantFileRef, AssistantMessageStatus } from "../types"
import { requestConfirmation } from "./confirmations"
import { assistantMemoryContext } from "./memory"
import { publishSessionUpdated, toMessageDto, toSessionDto } from "./sessions"
import { refreshSessionTitle } from "./titler"
import { appToolsFor, mcpToolsFor, memoryToolsFor, principalOf, scopedAuthFor, skillToolsFor, type McpTurn, type TurnIdentity, type TurnTool } from "./turn-tools"
import { launchDetachedTurn, registerTurn, subscribeTurn, type TurnHandle } from "./turn-hub"

/**
 * Turno do Agente Assistente (ZC-20; AI SDK `streamText`, como o runner do Agente Opex). O turno roda SOLTO no
 * processo (ZC-55), independente da conexão: a requisição de envio só assina o stream NDJSON do hub
 * (`turn-hub.ts`), e fechar o chat, recarregar ou perder a conexão não interrompe a resposta. Só o "Parar"
 * (`POST …/stop`) e o teto técnico de 240 s abortam; parar fecha o turno depois de uma folga curta, mesmo que o
 * provedor ignore o abort. Reserva (fallback) só antes de qualquer texto ou ferramenta.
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
    /** Tela aberta no navegador (ZC-24): elementos destacáveis visíveis e o guia/passo à vista. */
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

/** Prompt de sistema: estável entre turnos (a data e a hora vão no fim da mensagem da pessoa). */
export function instructionsFor(settings: Pick<AssistantFeatureSettings, "instructions" | "displayName">, context: { personName: string; companyName: string | null; companySlug: string | null; memories: string; skills: { name: string; description: string }[] }): string {
    const scope = context.companyName
        ? `Empresa aberta no CRM: ${context.companyName} (${context.companySlug}). As ferramentas de empresa usam esta empresa quando você não informar outra.`
        : "A pessoa está fora de um CRM (início, perfil ou administração): nas ferramentas de empresa, use a última empresa acessada ou pergunte qual empresa."
    const memories = context.memories.trim() ? `## Memórias e instruções permanentes\n${context.memories.trim()}` : ""
    return [
        `Seu nome é ${settings.displayName}.`,
        settings.instructions,
        "",
        ASSISTANT_LANGUAGE_RULES,
        "",
        ASSISTANT_SCREEN_RULES,
        "",
        `Pessoa que conversa com você: ${context.personName}. ${scope}`,
        "Você age como esta pessoa, com as permissões dela: só use as ferramentas disponíveis neste turno.",
        memories,
        skillsCatalogBlock(context.skills),
    ]
        .filter(Boolean)
        .join("\n")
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

async function loadHistory(sessionId: Types.ObjectId, summary: string, tela?: ScreenContext | null, extraContext = ""): Promise<ModelMessage[]> {
    const stored = await AssistantMessage.find({ sessionId }).sort({ seq: 1 }).select({ role: 1, modelMessages: 1 }).lean<Pick<IAssistantMessage, "role" | "modelMessages">[]>()
    const turns = stored.map((item) => ({ role: item.role, modelMessages: parseModelMessages(item.modelMessages) }))
    const context = [nowContext(), screenContextBlock(tela), extraContext].filter(Boolean).join("\n")
    return withTurnContext(stripPastReasoning(selectHistory(turns, summary).messages), context) as ModelMessage[]
}

const numberOrNull = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null)

/** Reserva a conversa (um turno por vez, atômico) e grava a mensagem da pessoa. */
async function claimSession(request: TurnRequest) {
    const { identity } = request
    await dbConnect()
    const now = new Date()
    const claimed = await AssistantSession.findOneAndUpdate(
        { _id: new Types.ObjectId(identity.sessionId), userId: new Types.ObjectId(identity.userId), status: { $ne: "running" } },
        { $set: { status: "running", turnStartedAt: now, turnHeartbeatAt: now, stopRequestedAt: null, lastError: null, lastMessageAt: now }, $inc: { nextSeq: 2, messageCount: 2 } },
        { new: false },
    ).lean()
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
        modelMessages: JSON.stringify([{ role: "user", content: request.modelText ?? request.text }]),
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
    launchDetachedTurn(
        async () => {
            const stopHeartbeat = startHeartbeat(claimed._id, turn)
            try {
                await runWithAgentPrincipal(principalOf(identity), () => executeTurn(request, settings, auth, { sessionId: claimed._id, summary: claimed.summary, seq: claimed.nextSeq + 1, assistantId, loadedTools: claimed.loadedTools ?? [] }, turn))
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
    summary: string
    seq: number
    assistantId: Types.ObjectId
    /** Ferramentas carregadas sob demanda nesta conversa (ZC-88), como estavam gravadas no começo do turno. */
    loadedTools: LoadedTool[]
}

/** JSON Schema da ferramenta pela regra única do MCP (`toolJsonSchema`), guardado por processo quando há chave. */
function convertSchema(tool: TurnTool): Record<string, unknown> {
    const convert = () => ("jsonSchema" in tool.modelInput ? tool.modelInput.jsonSchema : toolJsonSchema(tool.modelInput))
    return tool.schemaKey ? cachedSchema(tool.schemaKey, convert) : convert()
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
    let mcpCalls = 0
    let fullToolCount = 0
    const fullStepTokens: number[] = []
    const textOfParts = () => partsText(parts as { type: string; text?: string }[])

    try {
        const scoped = await scopedAuthFor(auth, identity.companySlug)
        const company = identity.companySlug ? await findActiveCompanyBySlug(identity.companySlug) : null
        const [memory, skills] = await Promise.all([assistantMemoryContext(identity.userId, identity.companyId), skillToolsFor(settings)])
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
        // conversão só acontece para o núcleo e para o que for carregado (`canActivate`), nunca para o catálogo inteiro.
        const broken = new Set<string>()
        const convertible = (tool: TurnTool): boolean => {
            if (broken.has(tool.name)) return false
            try {
                convertSchema(tool)
                return true
            } catch (error) {
                broken.add(tool.name)
                log.error({ err: error, tool: tool.name, sessionId: identity.sessionId }, "[assistant] ferramenta fora do turno: schema de entrada sem conversão")
                return false
            }
        }
        if (mode === "dynamic") {
            const pool = new Map(tools.map((tool) => [tool.name, tool]))
            dynamicTurn = createAssistantDynamicTurn({ tools, servers: mcp.servers, persisted: state.loadedTools, settings, canActivate: (name) => (pool.has(name) ? convertible(pool.get(name)!) : false) })
            tools.push(...dynamicTurn.metaTools)
        }
        const core = new Set(dynamicTurn?.coreNames ?? [])
        const byName = new Map(tools.map((tool) => [tool.name, tool]))
        const codes = new Map<string, string | null>()
        const confirmations = new Map<string, AssistantConfirmationDto>()
        const durations = new Map<string, number>()
        const arquivos = new Map<string, AssistantFileRef>()
        const toolSet: ToolSet = {}
        for (const tool of tools) {
            if ((!dynamicTurn || core.has(tool.name)) && !convertible(tool)) {
                byName.delete(tool.name)
                continue
            }
            toolSet[tool.name] = dynamicTool({
                description: tool.description,
                // Preguiçoso: só é lido quando a ferramenta vai ao provedor (já convertida e guardada acima ou na carga).
                inputSchema: jsonSchema(() => convertSchema(tool) as JSONSchema7),
                execute: async (input: unknown, options) => {
                    const begun = Date.now()
                    const args = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
                    dynamicTurn?.controller.onToolCalled(tool.name)
                    if (tool.group === "mcp") mcpCalls++
                    try {
                        if (tool.confirms) {
                            const origin = mcp?.origins.get(tool.name)
                            const confirmation = await requestConfirmation(identity, String(state.assistantId), tool, args, options.toolCallId, origin)
                            confirmations.set(options.toolCallId, confirmation)
                            codes.set(options.toolCallId, null)
                            return { status: "confirmation_required", summary: confirmation.summary, instruction: CONFIRMATION_INSTRUCTION }
                        }
                        const result = await tool.run(args)
                        if (result.arquivo) arquivos.set(options.toolCallId, result.arquivo)
                        codes.set(options.toolCallId, result.ok ? null : (result.code ?? errorCodeOfToolText(result.text)))
                        return result.ok ? result.text : { erro: result.text }
                    } finally {
                        durations.set(options.toolCallId, Date.now() - begun)
                    }
                },
            })
        }
        fullToolCount = Object.keys(toolSet).length
        const baseInstructions = instructionsFor(settings, { personName: auth.user.nome ?? "", companyName: company?.nome ?? null, companySlug: identity.companySlug, memories: memory.block, skills: skills.catalog })
        const instructions = dynamicTurn ? `${baseInstructions}\n\n${dynamicTurn.promptBlock}` : baseInstructions
        // A dica do domínio da tela vai no contexto do turno, nunca nas instruções (trocar de página não quebra o cache).
        const history = await loadHistory(state.sessionId, state.summary, request.tela, dynamicTurn ? screenDomainHint(request.tela, dynamicTurn.domains) : "")
        const activeTurn = dynamicTurn
        const prepareStep = activeTurn
            ? () => {
                  const step = activeTurn.controller.prepareStep()
                  const active = step.activeTools.filter((name) => name in toolSet)
                  return { activeTools: active, toolOrder: active }
              }
            : undefined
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
            let prepared: PreparedModel | null = null
            try {
                prepared = await prepareLanguageModel(choice.provider, choice.model, choice.variant, signal, aiEndUserOf(identity.companyId))
                const def = getAiProvider(choice.provider)
                const result = streamText({
                    model: prepared.model,
                    instructions,
                    messages: history,
                    tools: toolSet,
                    ...(prepareStep ? { prepareStep } : {}),
                    stopWhen: isStepCount(MAX_STEPS),
                    abortSignal: signal,
                    maxRetries: 0,
                    providerOptions: prepared.providerOptions,
                    ...(prepared.reasoning ? { reasoning: prepared.reasoning } : {}),
                    ...(def.supportsSampling ? { ...(settings.temperature != null ? { temperature: settings.temperature } : {}), ...(settings.maxOutputTokens != null ? { maxOutputTokens: settings.maxOutputTokens } : {}) } : {}),
                })
                const loop = (async () => {
                    for await (const part of result.fullStream) {
                        switch (part.type) {
                            case "text-delta":
                                if (!part.text) break
                                emitted = true
                                appendText(parts, part.text)
                                emit({ type: "text-delta", text: part.text })
                                break
                            case "tool-call": {
                                emitted = true
                                const tool = byName.get(part.toolName)
                                const label = tool?.label ?? "Trabalhando no seu pedido"
                                parts.push({ type: "tool", id: part.toolCallId, name: part.toolName, group: tool?.group ?? "", label, state: "running", input: safeJson(maskSecrets(tool, part.input)), output: null, error: null, errorCode: null, confirmation: null, durationMs: null })
                                emit({ type: "step-start", id: part.toolCallId, label })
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
                            case "finish-step":
                                if (dynamicTurn) dynamicTurn.controller.recordStepUsage(part.usage?.inputTokens)
                                else fullStepTokens.push(numberOrNull(part.usage?.inputTokens) ?? 0)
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
    const toolStats = turnToolStats(mode, dynamicTurn, { mcpCalls, fullToolCount, fullStepTokens })
    // Só contagens (ZC-88): nunca nomes de ferramentas, entradas ou saídas.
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
                    // Conjunto carregado para o próximo turno (teto com LRU), gravado mesmo com erro ou "Parar".
                    ...(dynamicTurn ? { loadedTools: (dynamicTurn as AssistantDynamicTurn).controller.snapshot() } : {}),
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

/** Contagens do turno sobre a entrega das ferramentas (log e `assistant_messages.toolStats`). */
export function turnToolStats(mode: AssistantToolLoadingMode, dynamicTurn: AssistantDynamicTurn | null, full: { mcpCalls: number; fullToolCount: number; fullStepTokens: number[] }): IAssistantToolStats {
    if (dynamicTurn) return { modo: mode, ...dynamicTurn.controller.metrics(), chamadasMcpExterno: full.mcpCalls }
    return {
        modo: mode,
        etapas: full.fullStepTokens.length,
        ferramentasPorEtapa: full.fullStepTokens.map(() => full.fullToolCount),
        tokensEntradaPorEtapa: [...full.fullStepTokens],
        carregadasNoInicio: 0,
        carregadasNoTurno: 0,
        buscas: 0,
        cargas: 0,
        descartadasNaRevalidacao: 0,
        chamadasMcpExterno: full.mcpCalls,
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
