import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DomainError } from "@/lib/auth/company-route"
import { publishToChannels } from "@/lib/pusher/channels"
import { userChannel } from "@/lib/pusher/channel-names"
import { AssistantMessage, AssistantPendingAction, AssistantSession, type IAssistantMessage, type IAssistantPart, type IAssistantSession } from "@/lib/db/models/Assistant"
import { ASSISTANT_SESSION_DELETED_EVENT, ASSISTANT_SESSION_UPDATED_EVENT, ASSISTANT_SESSIONS_LIST_LIMIT, ASSISTANT_HEARTBEAT_STALE_MS, ASSISTANT_STALE_TURN_MS } from "../constants"
import type { AssistantMessageDto, AssistantPart, AssistantSessionDto } from "../types"
import { Guide, type IGuide } from "@/lib/db/models/Guide"

/**
 * Conversas do Agente Assistente (SOMENTE servidor). Toda leitura é da própria pessoa (`userId`): a conversa de
 * outra pessoa responde 404, igual à inexistente. O DTO NUNCA leva termo técnico (nome de ferramenta, entrada,
 * resultado, modelo, tokens ou o texto cru do erro).
 */

export const sessionNotFound = () => new DomainError(404, "Conversa não encontrada", "NOT_FOUND")

const toObjectId = (id: string) => (Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : null)

type SessionFields = Pick<IAssistantSession, "_id" | "title" | "summary" | "titleSource" | "status" | "archived" | "messageCount" | "lastMessageAt" | "createdAt"> & Partial<Pick<IAssistantSession, "tipo" | "guiaId">>

export function toSessionDto(doc: SessionFields, guide?: { rota: string } | null): AssistantSessionDto {
    const isGuide = doc.tipo === "guia" && doc.guiaId != null
    return {
        id: String(doc._id),
        title: doc.title,
        summary: doc.summary,
        titleSource: doc.titleSource,
        status: doc.status,
        archived: doc.archived,
        messageCount: doc.messageCount,
        lastMessageAt: new Date(doc.lastMessageAt).toISOString(),
        createdAt: new Date(doc.createdAt).toISOString(),
        tipo: isGuide ? "guia" : "conversa",
        guia: isGuide ? { id: String(doc.guiaId), rota: guide?.rota ?? "" } : null,
    }
}

/** Parte gravada → parte exibida: o passo leva só o rótulo humano, o estado e o código do erro. */
export function toPublicPart(part: IAssistantPart): AssistantPart {
    if (part.type === "text") return { type: "text", text: part.text }
    return { type: "step", id: part.id, label: part.label, state: part.state, errorCode: part.state === "error" ? (part.errorCode ?? "ERRO") : null, confirmation: part.confirmation, ...(part.arquivo ? { arquivo: part.arquivo } : {}) }
}

export function toMessageDto(doc: Pick<IAssistantMessage, "_id" | "role" | "kind" | "text" | "clientMessageId" | "parts" | "status" | "errorCode" | "createdAt">): AssistantMessageDto {
    return {
        id: String(doc._id),
        role: doc.role,
        kind: doc.kind,
        text: doc.text,
        clientMessageId: doc.clientMessageId ?? null,
        parts: (doc.parts ?? []).map(toPublicPart),
        status: doc.status,
        errorCode: doc.errorCode ?? null,
        createdAt: new Date(doc.createdAt ?? Date.now()).toISOString(),
    }
}

export async function publishSessionUpdated(userId: string, sessionId: string): Promise<void> {
    await publishToChannels([userChannel(userId)], ASSISTANT_SESSION_UPDATED_EVENT, { id: sessionId })
}

/**
 * "Respondendo" sem processo vivo (reinício no meio do turno): sem batimento há 30 s — ou, em registro sem batimento,
 * depois do teto do turno + folga — vira erro acionável e a pessoa pode reenviar.
 */
export async function reconcileStaleSessions(userId: string, sessionId?: string): Promise<void> {
    const now = Date.now()
    const cutoff = new Date(now - ASSISTANT_STALE_TURN_MS)
    const heartbeatCutoff = new Date(now - ASSISTANT_HEARTBEAT_STALE_MS)
    const filter: Record<string, unknown> = {
        userId: new Types.ObjectId(userId),
        status: "running",
        $or: [{ turnHeartbeatAt: { $lt: heartbeatCutoff } }, { turnHeartbeatAt: null, turnStartedAt: null }, { turnHeartbeatAt: null, turnStartedAt: { $lt: cutoff } }],
    }
    if (sessionId) filter._id = new Types.ObjectId(sessionId)
    await AssistantSession.updateMany(filter, { $set: { status: "error", lastError: "stale", turnStartedAt: null, turnHeartbeatAt: null, stopRequestedAt: null } })
}

export async function listSessions(userId: string, options: { archived?: boolean } = {}): Promise<AssistantSessionDto[]> {
    await dbConnect()
    await reconcileStaleSessions(userId)
    const rows = await AssistantSession.find({ userId: new Types.ObjectId(userId), ...(options.archived === undefined ? {} : { archived: options.archived }) })
        .sort({ lastMessageAt: -1 })
        .limit(ASSISTANT_SESSIONS_LIST_LIMIT)
        .lean<IAssistantSession[]>()
    // Sessões de guia (ZC-24) só aparecem enquanto o guia está ativo e não arquivado.
    const guides = await activeGuidesById(rows.filter((row) => row.tipo === "guia" && row.guiaId).map((row) => row.guiaId!))
    return rows.filter((row) => row.tipo !== "guia" || (row.guiaId && guides.has(String(row.guiaId)))).map((row) => toSessionDto(row, row.guiaId ? guides.get(String(row.guiaId)) : null))
}

async function activeGuidesById(ids: Types.ObjectId[]): Promise<Map<string, { rota: string }>> {
    if (!ids.length) return new Map()
    const guides = await Guide.find({ _id: { $in: ids }, ativo: true, arquivado: false }).select({ rota: 1 }).lean<Pick<IGuide, "_id" | "rota">[]>()
    return new Map(guides.map((guide) => [String(guide._id), { rota: guide.rota }]))
}

/** Conversa da própria pessoa (outra pessoa ou inexistente → 404). */
export async function loadOwnSession(sessionId: string, userId: string): Promise<IAssistantSession> {
    await dbConnect()
    const id = toObjectId(sessionId)
    if (!id) throw sessionNotFound()
    await reconcileStaleSessions(userId, sessionId)
    const session = await AssistantSession.findOne({ _id: id, userId: new Types.ObjectId(userId) }).lean<IAssistantSession>()
    if (!session) throw sessionNotFound()
    return session
}

export async function getSessionDetail(sessionId: string, userId: string): Promise<{ session: AssistantSessionDto; messages: AssistantMessageDto[] }> {
    const session = await loadOwnSession(sessionId, userId)
    const messages = await AssistantMessage.find({ sessionId: session._id }).sort({ seq: 1 }).lean<IAssistantMessage[]>()
    return { session: toSessionDto(session), messages: messages.map(toMessageDto) }
}

export async function createSession(userId: string, companyId: string | null): Promise<IAssistantSession> {
    await dbConnect()
    const doc = await AssistantSession.create({ userId: new Types.ObjectId(userId), companyId: companyId ? new Types.ObjectId(companyId) : null, lastMessageAt: new Date() })
    return doc.toObject() as IAssistantSession
}

export async function updateSession(sessionId: string, userId: string, patch: { title?: string; archived?: boolean }): Promise<AssistantSessionDto> {
    const session = await loadOwnSession(sessionId, userId)
    const set: Record<string, unknown> = {}
    if (patch.title !== undefined) Object.assign(set, { title: patch.title, titleSource: "manual" })
    if (patch.archived !== undefined) set.archived = patch.archived
    const updated = await AssistantSession.findOneAndUpdate({ _id: session._id }, { $set: set }, { new: true }).lean<IAssistantSession>()
    if (!updated) throw sessionNotFound()
    await publishSessionUpdated(userId, sessionId)
    return toSessionDto(updated)
}

export async function deleteSession(sessionId: string, userId: string): Promise<void> {
    const session = await loadOwnSession(sessionId, userId)
    if (session.status === "running") throw new DomainError(409, "Aguarde a resposta terminar para excluir a conversa", "ASSISTANT_SESSION_BUSY")
    await AssistantMessage.deleteMany({ sessionId: session._id })
    await AssistantPendingAction.deleteMany({ sessionId: session._id })
    await AssistantSession.deleteOne({ _id: session._id })
    await publishToChannels([userChannel(userId)], ASSISTANT_SESSION_DELETED_EVENT, { id: sessionId })
}
