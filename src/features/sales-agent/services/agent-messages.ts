import { randomUUID } from "node:crypto"
import { Types } from "mongoose"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { loggerFor } from "@/lib/logger"
import { sendOutbound } from "@/features/whatsapp/outbound"
import { publishConversationUpdated, publishToConversation } from "@/features/conversations/services/conversation-events"
import { payloadFor } from "@/features/conversations/services/send-service"

/**
 * Envio das mensagens do Agente Vendedor pelo canal WhatsApp (`sendOutbound`), como as demais mensagens do CRM: gravadas com autor `agente` ("Agente · {nome}" no balão) e o
 * status do canal. Nunca lança: falha de canal fica na mensagem (`falha`) e no log.
 */
export async function sendAgentMessages(conversation: IConversation, input: { textos: string[]; agenteNome: string; sessionId: Types.ObjectId }): Promise<void> {
    const contact = (await Contact.findOne({ _id: conversation.contactId, companyId: conversation.companyId }).lean()) as IContact | null
    for (const texto of input.textos) {
        await deliverAgentMessage(conversation, contact, { tipo: "text", conteudo: { texto }, previa: texto, previaTipo: "text" }, input)
    }
    await publishConversationUpdated((await Conversation.findById(conversation._id).lean()) as IConversation)
}

const SEND_STATUSES = ["enviando", "enviada", "entregue", "lida", "falha"] as const
interface AgentSendResult {
    messageId: string
    status: (typeof SEND_STATUSES)[number]
}

/**
 * Documento (PDF da cotação) enviado pelo agente, com legenda: arquivo já na pasta da conversa.
 * Devolve a mensagem e a situação do envio (a cotação acompanha a situação dela).
 */
export async function sendAgentDocument(
    conversation: IConversation,
    input: { storageKey: string; fileName: string; size: number; legenda: string; agenteNome: string; sessionId: Types.ObjectId },
): Promise<AgentSendResult> {
    const contact = (await Contact.findOne({ _id: conversation.contactId, companyId: conversation.companyId }).lean()) as IContact | null
    const midia = { mediaType: "document", mimeType: "application/pdf", fileName: input.fileName, fileSize: input.size, storageKey: input.storageKey, status: "disponivel", ...(input.legenda ? { caption: input.legenda } : {}) }
    const sent = await deliverAgentMessage(conversation, contact, { tipo: "media", conteudo: { midia }, previa: input.legenda || input.fileName, previaTipo: "media:document" }, input)
    await publishConversationUpdated((await Conversation.findById(conversation._id).lean()) as IConversation)
    return sent
}

async function deliverAgentMessage(
    conversation: IConversation,
    contact: IContact | null,
    content: { tipo: "text" | "media"; conteudo: Record<string, unknown>; previa: string; previaTipo: string },
    agente: { agenteNome: string; sessionId: Types.ObjectId },
): Promise<AgentSendResult> {
    const log = loggerFor({ companyId: String(conversation.companyId) })
    const now = new Date()
    const message = (await Message.create({
        companyId: conversation.companyId,
        conversationId: conversation._id,
        direcao: "saida",
        autor: "agente",
        agente: { nome: agente.agenteNome, sessionId: agente.sessionId },
        tipo: content.tipo,
        conteudo: content.conteudo,
        status: contact?.celular ? "enviando" : "falha",
        erro: contact?.celular ? null : { code: "NO_PHONE", message: "Contato sem celular válido para WhatsApp", retryable: false },
        enviadaEm: now,
        whatsappNumberId: conversation.whatsappNumberId ?? null,
    })).toObject() as IMessage
    await Conversation.updateOne({ _id: conversation._id }, { $set: { ultimaMensagemEm: now, ultimaMensagemPrevia: content.previa.slice(0, 140), ultimaMensagemTipo: content.previaTipo, vez: "cliente", ultimoOutboundEm: now, primeiraRespostaPendenteDesde: null, updatedAt: now } })
    await publishToConversation(conversation, "message-created", { conversationId: String(conversation._id), messageId: String(message._id) })
    if (!contact?.celular) return { messageId: String(message._id), status: "falha" }
    const idempotencyKey = randomUUID()
    await Message.updateOne({ _id: message._id }, { $set: { idempotencyKey } })
    try {
        const payload = content.tipo === "text" ? { type: "text" as const, text: String(content.conteudo.texto ?? "") } : await payloadFor(message)
        const result = await sendOutbound({ to: contact.celular, payload, idempotencyKey, messageId: String(message._id), correlationId: String(conversation._id), companyId: String(conversation.companyId), whatsappNumberId: conversation.whatsappNumberId ? String(conversation.whatsappNumberId) : null, origem: "agente" })
        if (result.status === "sent") {
            await Message.updateOne({ _id: message._id, status: "enviando" }, { $set: { status: "enviada", canalMessageId: result.providerMessageId, outboundMessageId: result.outboundMessageId ?? null } })
        } else {
            await Message.updateOne({ _id: message._id }, { $set: { status: "falha", erro: { code: result.errorCode, message: result.errorMessage, retryable: result.retryable } } })
            log.warn({ conversationId: String(conversation._id), code: result.errorCode }, "[sales-agent] Falha no envio da mensagem do agente")
        }
    } catch (error) {
        await Message.updateOne({ _id: message._id }, { $set: { status: "falha", erro: { code: "CHANNEL_UNAVAILABLE", message: error instanceof Error ? error.message : "Falha no envio", retryable: true } } })
        log.warn({ conversationId: String(conversation._id), err: error instanceof Error ? error.message : error }, "[sales-agent] Canal WhatsApp indisponível para a mensagem do agente")
    }
    const updated = (await Message.findById(message._id).select("status").lean()) as Pick<IMessage, "status"> | null
    const status = SEND_STATUSES.includes(updated?.status as AgentSendResult["status"]) ? (updated!.status as AgentSendResult["status"]) : "falha"
    await publishToConversation(conversation, "message-status", { messageId: String(message._id), status: updated?.status ?? "falha" })
    return { messageId: String(message._id), status }
}
