import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { WhatsAppNumber, type IWhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { integrationDebug } from "@/lib/integrations/debug"
import { loggerFor } from "@/lib/logger"
import { canonicalizeChannelNumber } from "@/features/clients/utils/phone"
import { messagePreviewText, previewKind } from "@/features/conversations/utils/message-text"
import { publishConversationUpdated, publishToConversation } from "@/features/conversations/services/conversation-events"
import { onPhoneReply } from "@/features/sales-agent/services/session-service"
import type { EchoEvent } from "../meta/webhook-parser"
import { normalizeInbound } from "./normalizer"
import { routeInboundInCompany } from "./routing"

/**
 * Eco da Meta em coexistência (ZC-51, campo `smb_message_echoes`): mensagem enviada pelo app WhatsApp Business no
 * celular. Entra na conversa de cada empresa ativa com o número ativo como enviada pela empresa, com a marca "Enviada
 * pelo celular" (como no WhatsApp Web), e conta como resposta humana — o Agente Atendente só para com "Parar de responder
 * quando uma pessoa responder" ligado (na Meta não há regra por instância). Não abre a janela de 24 h, não cria lead e
 * não aciona o agente. Idempotente por `(companyId, canalMessageId)`.
 */

export type EchoOutcome = "registrada" | "duplicada" | "descartada"

const dbg = integrationDebug("meta")
const onlyDigits = (value: string) => value.replace(/\D/g, "")

export async function recordMetaPhoneMessage(companyId: Types.ObjectId, number: IWhatsAppNumber, event: EchoEvent): Promise<EchoOutcome> {
    const inbound = normalizeInbound(event.message)
    if (inbound.reaction) return "descartada"
    if (await Message.exists({ companyId, canalMessageId: inbound.channelMessageId })) return "duplicada"
    const celular = canonicalizeChannelNumber(onlyDigits(event.to))
    const { conversation } = await routeInboundInCompany({ companyId, celular, displayName: null, phoneNumberId: number.phoneNumberId, whatsappNumberId: number._id })
    let message: IMessage
    try {
        message = (
            await Message.create({
                companyId,
                conversationId: conversation._id,
                direcao: "saida",
                autor: "usuario",
                userId: null,
                enviadaPeloCelular: true,
                tipo: inbound.tipo,
                conteudo: inbound.conteudo,
                status: "enviada",
                canalMessageId: inbound.channelMessageId,
                enviadaEm: inbound.receivedAt,
                whatsappNumberId: number._id,
            })
        ).toObject() as IMessage
    } catch (error) {
        if ((error as { code?: number }).code === 11000) return "duplicada"
        throw error
    }
    await Conversation.updateOne(
        { _id: conversation._id },
        {
            $set: {
                ultimaMensagemEm: inbound.receivedAt,
                ultimaMensagemPrevia: messagePreviewText(inbound.tipo, inbound.conteudo).slice(0, 140),
                ultimaMensagemTipo: previewKind(inbound.tipo, inbound.conteudo),
                vez: "cliente",
                ultimoOutboundEm: inbound.receivedAt,
                primeiraRespostaPendenteDesde: null,
                updatedAt: new Date(),
            },
        },
    )
    await onPhoneReply(String(companyId), conversation._id, null)
    const updated = (await Conversation.findById(conversation._id).lean()) as IConversation
    await publishToConversation(updated, "message-created", { conversationId: String(updated._id), messageId: String(message._id) })
    await publishConversationUpdated(updated)
    loggerFor({ companyId: String(companyId) }).info({ conversationId: String(updated._id), whatsappNumberId: String(number._id) }, "[whatsapp] Mensagem enviada pelo celular (eco da Meta)")
    return "registrada"
}

/** Um eco do webhook → cada empresa ativa que cadastrou o número (ativo). A falha numa empresa não impede as outras. */
export async function processEchoEvent(event: EchoEvent): Promise<{ outcome: EchoOutcome; failures: number }> {
    await dbConnect()
    const numbers = ((await WhatsAppNumber.find({ phoneNumberId: event.phoneNumberId }).lean()) as IWhatsAppNumber[]).filter((number) => number.ativo !== false)
    if (numbers.length === 0) {
        dbg.info(`Eco descartado: número ${event.phoneNumberId} não cadastrado ou desativado`)
        return { outcome: "descartada", failures: 0 }
    }
    const companies = (await Company.find({ _id: { $in: numbers.map((number) => number.companyId) }, ativa: true }).select({ _id: 1 }).lean()) as Array<{ _id: Types.ObjectId }>
    if (companies.length === 0) {
        dbg.info(`Eco descartado: as empresas do número ${event.phoneNumberId} estão inativas`)
        return { outcome: "descartada", failures: 0 }
    }
    let registered = 0
    let failures = 0
    for (const company of companies) {
        const number = numbers.find((item) => String(item.companyId) === String(company._id))!
        try {
            if ((await recordMetaPhoneMessage(company._id, number, event)) === "registrada") registered += 1
        } catch (error) {
            failures += 1
            loggerFor({ companyId: String(company._id) }).error({ err: error, messageId: event.message.id }, "[whatsapp] Falha ao registrar mensagem enviada pelo celular")
            dbg.error(`Eco ${event.message.id} não registrado na empresa ${String(company._id)}`, error)
        }
    }
    return { outcome: registered > 0 ? "registrada" : "duplicada", failures }
}
