import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DomainError } from "@/lib/auth/company-route"
import { decryptSecret, encryptSecret, type EncryptedSecret } from "@/lib/crypto/secretBox"
import { AssistantMcpServer, AssistantMessage, AssistantPendingAction, AssistantSession, type IAssistantMcpServer, type IAssistantPart, type IAssistantPendingAction } from "@/lib/db/models/Assistant"
import { loadAiFeature } from "@/features/ai/server/settings"
import { MCP_TOOLS } from "@/features/mcp/tools"
import { getAuthContext } from "@/lib/auth/server"
import { runWithAgentPrincipal } from "@/lib/auth/token-principal-store"
import { loggerFor } from "@/lib/logger"
import { ASSISTANT_PENDING_ACTION_TTL_MS } from "../constants"
import { mcpServerAllowedFor } from "../mcp"
import { describeAction } from "./confirmation-summary"
import type { AssistantConfirmationDto } from "../types"
import { callMcpTool, memoryToolsFor, principalOf, runAppTool, scopedAuthFor, type ToolRunResult, type TurnIdentity, type TurnTool } from "./turn-tools"

const log = loggerFor({ module: "assistant", area: "confirmations" })

/**
 * Ações à espera de Confirmar/Cancelar no chat (cópia do fluxo de confirmações do Agente Opex). A ferramenta NÃO
 * executa: grava a ação (entrada cifrada, 24 h) e devolve ao modelo `confirmation_required`. A decisão reclama a
 * ação atomicamente (uma execução só, mesmo com duas abas), RELÊ a política do administrador (desligada → falha) e
 * executa pelo mesmo caminho do turno, com o perfil da pessoa revalidado.
 */

interface SealedInput {
    input: Record<string, unknown>
    mcp?: { serverId: string; original: string }
}

const seal = (value: SealedInput) => JSON.stringify(encryptSecret(JSON.stringify(value)))
const unseal = (value: string): SealedInput => JSON.parse(decryptSecret(JSON.parse(value) as EncryptedSecret)) as SealedInput

export async function requestConfirmation(
    identity: TurnIdentity,
    messageId: string,
    tool: TurnTool,
    input: Record<string, unknown>,
    toolCallId: string,
    mcp?: { server: IAssistantMcpServer; original: string },
): Promise<AssistantConfirmationDto> {
    await dbConnect()
    // Resumo humano montado no servidor a partir da entrada gravada (alvo e conteúdo): é o que a pessoa confere.
    const summary = await describeAction(tool, input, identity)
    const doc = await AssistantPendingAction.create({
        sessionId: new Types.ObjectId(identity.sessionId),
        userId: new Types.ObjectId(identity.userId),
        messageId,
        toolCallId,
        toolName: tool.name,
        summary,
        input: seal({ input, ...(mcp ? { mcp: { serverId: String(mcp.server._id), original: mcp.original } } : {}) }),
        companySlug: identity.companySlug,
        expiresAt: new Date(Date.now() + ASSISTANT_PENDING_ACTION_TTL_MS),
    })
    return { actionId: String(doc._id), summary, status: "pending" }
}

export type Decision = "confirm" | "cancel"

export interface DecisionOutcome {
    action: IAssistantPendingAction
    status: "confirmed" | "cancelled" | "failed"
    result: ToolRunResult | null
}

async function markPart(action: IAssistantPendingAction, status: NonNullable<IAssistantPart & { type: "tool" }>["confirmation"] extends infer C ? (C extends { status: infer S } ? S : never) : never) {
    if (!Types.ObjectId.isValid(action.messageId)) return
    const message = await AssistantMessage.findById(action.messageId).lean()
    if (!message) return
    const parts = (message.parts ?? []).map((part) => (part.type === "tool" && part.confirmation?.actionId === String(action._id) ? { ...part, confirmation: { ...part.confirmation, status } } : part))
    await AssistantMessage.updateOne({ _id: message._id }, { $set: { parts } })
}

/** Executa a ação pela política ATUAL do administrador (ferramenta desligada depois do pedido → falha). */
async function execute(action: IAssistantPendingAction, identity: TurnIdentity): Promise<ToolRunResult> {
    const sealed = unseal(action.input)
    const settings = (await loadAiFeature("assistant")).settings
    if (!settings.enabled) return { ok: false, code: "ASSISTANT_UNAVAILABLE", text: "ASSISTANT_UNAVAILABLE: o assistente foi desligado." }
    if (sealed.mcp) {
        const server = Types.ObjectId.isValid(sealed.mcp.serverId) ? await AssistantMcpServer.findById(sealed.mcp.serverId).lean<IAssistantMcpServer>() : null
        if (!server || !server.enabled) return { ok: false, code: "FORBIDDEN", text: "FORBIDDEN: o serviço conectado foi desligado." }
        // As ferramentas externas não passam pelas permissões do CRM: a liberação por perfil é relida agora (perfil da
        // empresa do pedido), e a ferramenta precisa continuar no servidor.
        const roles = await runWithAgentPrincipal(principalOf(identity), async () => {
            const auth = await getAuthContext()
            const scoped = await scopedAuthFor(auth, identity.companySlug).catch(() => auth)
            return scoped.roles.map((role) => role.id)
        })
        if (!mcpServerAllowedFor(server, roles)) return { ok: false, code: "FORBIDDEN", text: "FORBIDDEN: o perfil desta pessoa não usa mais este serviço." }
        if (!(server.tools ?? []).some((tool) => tool.name === sealed.mcp!.original)) return { ok: false, code: "NOT_FOUND", text: "NOT_FOUND: a ferramenta não existe mais neste serviço." }
        return callMcpTool(server, sealed.mcp.original, sealed.input)
    }
    if (settings.disabledTools.includes(action.toolName)) return { ok: false, code: "FORBIDDEN", text: "FORBIDDEN: a ferramenta foi desligada pelo administrador." }
    const app = MCP_TOOLS.find((tool) => tool.name === action.toolName)
    if (app) return runAppTool(app, sealed.input, identity)
    const own = memoryToolsFor(settings, identity).find((tool) => tool.name === action.toolName)
    if (own) return own.run(sealed.input)
    return { ok: false, code: "FORBIDDEN", text: "FORBIDDEN: ferramenta indisponível." }
}

export async function decideAction(actionId: string, decision: Decision, identity: Omit<TurnIdentity, "sessionId" | "companySlug" | "companyId"> & { companyId: string | null }): Promise<DecisionOutcome> {
    await dbConnect()
    if (!Types.ObjectId.isValid(actionId)) throw new DomainError(404, "Ação não encontrada", "NOT_FOUND")
    const now = new Date()
    // A conversa precisa estar livre: a continuação com o resultado é um turno novo.
    const pendingRow = await AssistantPendingAction.findOne({ _id: new Types.ObjectId(actionId), userId: new Types.ObjectId(identity.userId) }).select({ sessionId: 1 }).lean()
    if (pendingRow && (await AssistantSession.exists({ _id: pendingRow.sessionId, status: "running" }))) throw new DomainError(409, "O assistente ainda está respondendo nesta conversa.", "ASSISTANT_SESSION_BUSY")
    // Reclama atomicamente: uma decisão só por ação (a segunda aba recebe 409).
    const claimed = await AssistantPendingAction.findOneAndUpdate(
        { _id: new Types.ObjectId(actionId), userId: new Types.ObjectId(identity.userId), status: "pending", expiresAt: { $gt: now } },
        { $set: { status: decision === "confirm" ? "running" : "cancelled", decidedAt: now } },
        { new: true },
    ).lean<IAssistantPendingAction>()
    if (!claimed) {
        const current = await AssistantPendingAction.findOne({ _id: new Types.ObjectId(actionId), userId: new Types.ObjectId(identity.userId) }).lean<IAssistantPendingAction>()
        if (!current) throw new DomainError(404, "Ação não encontrada", "NOT_FOUND")
        if (current.status === "pending" && current.expiresAt <= now) {
            await AssistantPendingAction.updateOne({ _id: current._id, status: "pending" }, { $set: { status: "expired" } })
            await markPart(current, "expired")
            throw new DomainError(409, "Esta confirmação expirou. Peça de novo ao assistente.", "ASSISTANT_ACTION_EXPIRED")
        }
        throw new DomainError(409, "Esta ação já foi decidida.", "ASSISTANT_ACTION_DECIDED")
    }
    const turnIdentity: TurnIdentity = { ...identity, sessionId: String(claimed.sessionId), companySlug: claimed.companySlug, companyId: identity.companyId }
    if (decision === "cancel") {
        await markPart(claimed, "cancelled")
        return { action: claimed, status: "cancelled", result: null }
    }
    let result: ToolRunResult
    try {
        result = await execute(claimed, turnIdentity)
    } catch (error) {
        // Nunca deixa a ação presa em "running": falha inesperada (segredo ilegível, banco) vira "não deu certo".
        log.error({ err: error, actionId, sessionId: String(claimed.sessionId) }, "[assistant] falha ao executar a ação confirmada")
        result = { ok: false, code: "INTERNAL", text: "INTERNAL: não foi possível executar a ação." }
    }
    const status = result.ok ? "confirmed" : "failed"
    await AssistantPendingAction.updateOne({ _id: claimed._id }, { $set: { status } })
    await markPart(claimed, status)
    return { action: claimed, status, result }
}
