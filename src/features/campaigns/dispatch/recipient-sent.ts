import { Types } from "mongoose"
import type { ICampaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient, type ICampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Client } from "@/lib/db/models/Client"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Message } from "@/lib/db/models/Message"
import { loggerFor } from "@/lib/logger"
import { publishConversationUpdated, publishToConversation } from "@/features/conversations/services/conversation-events"
import { evaluateConversationOwner } from "@/features/conversations/services/conversation-assignment"
import { reserveForCampaign } from "@/features/conversations/services/campaign-reservation"
import { createLead } from "@/features/funnel/services/lead-creation-service"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { campaignReservationHours } from "../utils/reservation"
import { upsertWithRetry } from "@/features/whatsapp/inbound/routing"
import type { CampaignTemplateValue } from "../utils/template-variables"

/**
 * Destinatário enviado pelo motor de disparo (cópia do `applyCampaignRecipientEvent` `sent` do CRM
 * antigo): registra a mensagem de template na conversa do contato NO NÚMERO da campanha (criada se faltar,
 * ZC-37), aplica a regra
 * da carteira e a reserva da campanha, e cria o lead em Prospecção (origem `campanha`). Reentrega é
 * segura: `canalMessageId` único e lead em andamento reaproveitado.
 */

export interface SentRecipientInput {
    campaign: ICampaign
    recipient: ICampaignRecipient
    providerMessageId: string | null
    texto: string
    sentAt: Date
}

async function recordCampaignMessage({ campaign, recipient, providerMessageId, texto, sentAt }: SentRecipientInput): Promise<Types.ObjectId | null> {
    if (!recipient.contactId || !providerMessageId) return null
    const client = await Client.findOne({ _id: recipient.clientId, companyId: campaign.companyId }).select("_id filialId").lean()
    const whatsappNumberId = campaign.whatsappNumberId ?? null
    const conversation = await upsertWithRetry(
        async () =>
            (await Conversation.findOneAndUpdate(
                { companyId: campaign.companyId, contactId: recipient.contactId, whatsappNumberId },
                { $setOnInsert: { clientId: recipient.clientId, filialId: client?.filialId ?? null, createdAt: new Date() } },
                { upsert: true, returnDocument: "after" },
            ).lean()) as IConversation,
    )
    const value = campaign.template as CampaignTemplateValue | null
    let messageId: Types.ObjectId
    try {
        const created = await Message.create({
            companyId: campaign.companyId,
            conversationId: conversation._id,
            direcao: "saida",
            autor: "sistema",
            tipo: "template",
            conteudo: { texto, templateName: value?.nome, templateId: value?.templateId, language: value?.idioma },
            status: "enviada",
            canalMessageId: providerMessageId,
            campanhaId: campaign._id,
            whatsappNumberId,
            enviadaEm: sentAt,
        })
        messageId = created._id
    } catch (error) {
        if ((error as { code?: number }).code === 11000) return null
        throw error
    }
    await Conversation.updateOne(
        { _id: conversation._id },
        { $set: { ultimaMensagemEm: sentAt, ultimaMensagemPrevia: texto.slice(0, 140), ultimaMensagemTipo: "template", vez: "cliente", ultimoOutboundEm: sentAt, updatedAt: new Date() } },
    )
    // Regra da carteira: só conversa sem responsável. Responsável do destinatário elegível recebe a
    // conversa reservada pela campanha; sem responsável ou inelegível, a regra decide (Bolsão).
    if (!conversation.responsavelId) {
        const candidatoId = recipient.responsavelId ? String(recipient.responsavelId) : null
        const log = loggerFor({ companyId: String(campaign.companyId) })
        const outcome = await evaluateConversationOwner(conversation._id, { origem: "campanha", candidatoId }).catch((error: unknown) => {
            log.warn({ err: error, conversationId: String(conversation._id) }, "[campaigns] Falha ao aplicar a regra da carteira")
            return "inalterada" as const
        })
        if (outcome === "atribuida" && candidatoId) {
            await reserveForCampaign(conversation._id, { userId: candidatoId, campanhaId: campaign._id, horas: campaignReservationHours(campaign) }).catch((error: unknown) =>
                log.warn({ err: error, conversationId: String(conversation._id) }, "[campaigns] Falha ao reservar a conversa"),
            )
        }
    }
    await publishToConversation(conversation, "message-created", { conversationId: String(conversation._id), messageId: String(messageId) })
    await publishConversationUpdated((await Conversation.findById(conversation._id).lean()) as IConversation)
    return messageId
}

export async function applyRecipientSent(input: SentRecipientInput): Promise<void> {
    const { campaign, recipient } = input
    const log = loggerFor({ companyId: String(campaign.companyId) })
    const messageId = await recordCampaignMessage(input).catch((error: unknown) => {
        log.error({ err: error, campaignId: String(campaign._id) }, "[campaigns] Falha ao registrar a mensagem da campanha na conversa")
        return null
    })
    if (recipient.leadId) {
        if (messageId) await CampaignRecipient.updateOne({ _id: recipient._id }, { $set: { messageId } })
        return
    }
    const client = await Client.findOne({ _id: recipient.clientId, companyId: campaign.companyId }).select("_id filialId optOut").lean()
    if (!client || client.optOut) {
        if (messageId) await CampaignRecipient.updateOne({ _id: recipient._id }, { $set: { messageId } })
        return
    }
    const { lead, created } = await createLead({
        companyId: String(campaign.companyId),
        // Coluna da automação de entrada do quadro da empresa (de fábrica, Prospecção).
        etapa: (await getFunnelBoard(String(campaign.companyId))).automacoes.entrada,
        clientId: client._id,
        filialId: client.filialId ?? null,
        responsavelId: recipient.responsavelId ?? null,
        campanhaOrigemId: campaign._id,
        origem: "campanha",
        userId: null,
    })
    await CampaignRecipient.updateOne({ _id: recipient._id }, { $set: { leadId: lead._id, ...(messageId ? { messageId } : {}) } })
    if (!created) log.info({ campaignId: String(campaign._id), leadId: String(lead._id) }, "[campaigns] Cliente já tinha lead em andamento; envio só registrado")
}
