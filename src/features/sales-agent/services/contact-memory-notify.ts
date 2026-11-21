import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { publishToConversation } from "@/features/conversations/services/conversation-events"
import { CLIENT_CONTACT_MEMORIES_EVENT, CONTACT_MEMORIES_EVENT } from "../constants"

/**
 * Avisa as telas de que as memórias do contato mudaram: as conversas do contato (painel do Atendimento)
 * e, com cliente vinculado, a ficha do cliente (canal da empresa e da filial do cliente). O contato é
 * conferido na empresa (`{ _id, companyId }`): canal de contato de outra empresa não avisa ninguém.
 * Payload só com ids. Nunca lança.
 */
export async function notifyContactMemories(companyId: string, contactId: Types.ObjectId | string): Promise<void> {
    try {
        await dbConnect()
        const contact = await Contact.findOne({ _id: contactId, companyId }).select("clientId").lean()
        if (!contact) return
        const conversations = (await Conversation.find({ companyId, contactId }).select("_id companyId").lean()) as Array<Pick<IConversation, "_id" | "companyId">>
        for (const conversation of conversations) await publishToConversation(conversation, CONTACT_MEMORIES_EVENT, { conversationId: String(conversation._id) })
        if (!contact.clientId) return
        const client = await Client.findOne({ _id: contact.clientId, companyId }).select("filialId").lean()
        await publishCompanyEvent({ companyId, filialId: client?.filialId ? String(client.filialId) : null, event: CLIENT_CONTACT_MEMORIES_EVENT, payload: { clientId: String(contact.clientId) } })
    } catch (error) {
        loggerFor({ companyId }).warn({ err: error, contactId: String(contactId) }, "[sales-agent] Falha ao avisar a mudança nas memórias do contato")
    }
}
