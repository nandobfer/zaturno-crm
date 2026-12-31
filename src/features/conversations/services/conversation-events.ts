import type { ClientSession, Types } from "mongoose"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { ConversationEvent, type ConversationEventType } from "@/lib/db/models/ConversationEvent"
import { companyConversationChannel, publishCompanyEvent, publishToChannels, userChannel } from "@/lib/pusher/channels"
import { CONVERSATION_ASSIGNED_EVENT, type ConversationAssignedPayload } from "../types"

/** Eventos de conversa: pílulas na linha do tempo + tempo real (payload mínimo). */

export async function recordConversationEvent({ session, ...input }: {
    companyId: string | Types.ObjectId
    conversationId: string | Types.ObjectId
    tipo: ConversationEventType
    dados?: Record<string, unknown>
    userId?: string | null
    session?: ClientSession
}) {
    const event = { ...input, dados: input.dados ?? {}, userId: input.userId ?? null, em: new Date() }
    if (session) await ConversationEvent.create([event], { session })
    else await ConversationEvent.create(event)
}

const totalUnread = (conversation: Pick<IConversation, "naoLidas">) => (conversation.naoLidas ?? []).reduce((sum, item) => sum + (item.total ?? 0), 0)

/** `conversation-updated` nos canais de lista (sem filial → só `-all`). */
export async function publishConversationUpdated(conversation: IConversation) {
    return publishCompanyEvent({
        companyId: String(conversation.companyId),
        filialId: conversation.filialId ? String(conversation.filialId) : null,
        event: "conversation-updated",
        payload: {
            conversationId: String(conversation._id),
            responsavelId: conversation.responsavelId ? String(conversation.responsavelId) : null,
            bolsao: Boolean(conversation.bolsaoDesde),
            naoLidas: totalUnread(conversation),
            ultimaMensagemEm: conversation.ultimaMensagemEm ? new Date(conversation.ultimaMensagemEm).toISOString() : null,
            // Card do funil (ZC-46): acha o card pelo cliente/contato e mostra a janela de 24 h.
            clientId: conversation.clientId ? String(conversation.clientId) : null,
            contactId: conversation.contactId ? String(conversation.contactId) : null,
            janelaExpiraEm: conversation.janelaExpiraEm ? new Date(conversation.janelaExpiraEm).toISOString() : null,
        },
    })
}

/** Evento no canal da conversa aberta (`message-created`, `message-status`, ...). */
export async function publishToConversation(conversation: Pick<IConversation, "_id" | "companyId">, event: string, payload: Record<string, unknown>) {
    await publishToChannels([companyConversationChannel(String(conversation.companyId), String(conversation._id))], event, payload, String(conversation.companyId))
}

/**
 * `conversation-taken`/`released` na lista e na conversa. `bolsao` diz se a conversa está no Bolsão;
 * `automatica` marca a atribuição pela regra da carteira (sem alguém clicar em Assumir).
 */
export async function publishConversationOwnership(conversation: IConversation, event: "conversation-taken" | "conversation-released", extra: { automatica?: boolean } = {}) {
    return publishCompanyEvent({
        companyId: String(conversation.companyId),
        filialId: conversation.filialId ? String(conversation.filialId) : null,
        event,
        payload: {
            conversationId: String(conversation._id),
            responsavelId: conversation.responsavelId ? String(conversation.responsavelId) : null,
            bolsao: Boolean(conversation.bolsaoDesde),
            ...(extra.automatica ? { automatica: true } : {}),
        },
        extraChannels: [companyConversationChannel(String(conversation.companyId), String(conversation._id))],
    })
}

/**
 * Aviso de atribuição/transferência só nos canais pessoais de quem recebe e de quem
 * perde a conversa (os toasts). As listas são atualizadas pelo `conversation-taken`.
 */
export async function publishConversationAssigned(payload: ConversationAssignedPayload) {
    const users = [...new Set([payload.paraUserId, payload.deUserId].filter((id): id is string => Boolean(id)))]
    await publishToChannels(users.map(userChannel), CONVERSATION_ASSIGNED_EVENT, { ...payload }, payload.companyId)
}

/**
 * Soma 1 às não lidas do responsável (ou da fila sem responsável — `userId: null`). Duas
 * operações atômicas: incrementa se a entrada existir, senão cria.
 */
export async function incrementUnread(conversationId: Types.ObjectId, responsavelId: Types.ObjectId | null) {
    const res = await Conversation.updateOne({ _id: conversationId, "naoLidas.userId": responsavelId }, { $inc: { "naoLidas.$.total": 1 } })
    if (res.matchedCount === 0) await Conversation.updateOne({ _id: conversationId }, { $push: { naoLidas: { userId: responsavelId, total: 1 } } })
}
