import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DomainError } from "@/lib/auth/company-route"
import { publishToChannels } from "@/lib/pusher/channels"
import { userChannel } from "@/lib/pusher/channel-names"
import { AssistantMessage, AssistantPendingAction, AssistantSession, type IAssistantMessage, type IAssistantPart, type IAssistantSession } from "@/lib/db/models/Assistant"
import { ASSISTANT_SESSION_DELETED_EVENT, ASSISTANT_SESSION_UPDATED_EVENT, ASSISTANT_SESSIONS_LIST_LIMIT, ASSISTANT_STALE_TURN_MS } from "../constants"
import type { AssistantMessageDto, AssistantPart, AssistantSessionDto } from "../types"

/**
 * Conversas do Agente Assistente (SOMENTE servidor). Toda leitura é da própria pessoa (`userId`): a conversa de
 * outra pessoa responde 404, igual à inexistente. O DTO NUNCA leva termo técnico (nome de ferramenta, entrada,
 * resultado, modelo, tokens ou o texto cru do erro).
 */

export const sessionNotFound = () => new DomainError(404, "Conversa não encontrada", "NOT_FOUND")

const toObjectId = (id: string) => (Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : null)

export function toSessionDto(doc: Pick<IAssistantSession, "_id" | "title" | "summary" | "titleSource" | "status" | "archived" | "messageCount" | "lastMessageAt" | "createdAt">): AssistantSessionDto {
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
    }
}

/** Parte gravada → parte exibida: o passo leva só o rótulo humano, o estado e o código do erro. */
export function toPublicPart(part: IAssistantPart): AssistantPart {
    if (part.type === "text") return { type: "text", text: part.text }
    return { type: "step", id: part.id, label: part.label, state: part.state, errorCode: part.state === "error" ? (part.errorCode ?? "ERRO") : null, confirmation: part.confirmation }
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
 * "Respondendo" sem processo vivo (reinício ou queda da função): depois do teto do turno + folga, vira erro
 * acionável e a pessoa pode reenviar.
 */
export async function reconcileStaleSessions(userId: string, sessionId?: string): Promise<void> {
    const cutoff = new Date(Date.now() - ASSISTANT_STALE_TURN_MS)
    const filter: Record<string, unknown> = { userId: new Types.ObjectId(userId), status: "running", $or: [{ turnStartedAt: null }, { turnStartedAt: { $lt: cutoff } }] }
    if (sessionId) filter._id = new Types.ObjectId(sessionId)
    await AssistantSession.updateMany(filter, { $set: { status: "error", lastError: "stale", turnStartedAt: null } })
}

export async function listSessions(userId: string, options: { archived?: boolean } = {}): Promise<AssistantSessionDto[]> {
    await dbConnect()
    await reconcileStaleSessions(userId)
    const rows = await AssistantSession.find({ userId: new Types.ObjectId(userId), ...(options.archived === undefined ? {} : { archived: options.archived }) })
        .sort({ lastMessageAt: -1 })
        .limit(ASSISTANT_SESSIONS_LIST_LIMIT)
        .lean<IAssistantSession[]>()
    return rows.map(toSessionDto)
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
