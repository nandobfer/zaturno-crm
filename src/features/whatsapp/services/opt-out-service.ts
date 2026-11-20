import type { Types } from "mongoose"
import { Campaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Client } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import type { IConversation } from "@/lib/db/models/Conversation"
import { Lead } from "@/lib/db/models/Lead"
import { Message } from "@/lib/db/models/Message"
import { Quote } from "@/lib/db/models/Quote"
import { recordAudit } from "@/lib/audit/record"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { onContactOptOut, onOptOut } from "@/features/funnel/services/lead-automation"
import { recordConversationEvent } from "@/features/conversations/services/conversation-events"
import { looksLikePriceQuestion, type OptOutKind } from "@/features/conversations/utils/opt-out"

/**
 * Opt-out é por CLIENTE na empresa (research R15): bloqueia compositor, campanhas e botões e move
 * o lead para Opt-out. Contato ainda não identificado guarda `optOutEm` e o vínculo propaga ao
 * cliente. Nunca é desfeito por importação.
 */

/** Conversa de preço: cotação aberta do cliente ou pergunta de preço nas últimas mensagens. */
export async function priceContextFor(conversation: IConversation, clientId: Types.ObjectId | null): Promise<boolean> {
    if (clientId) {
        const leads = await Lead.find({ companyId: conversation.companyId, clientId }).select("_id").lean()
        if (leads.length && (await Quote.exists({ companyId: conversation.companyId, leadId: { $in: leads.map((lead) => lead._id) }, status: "aberta" }))) return true
    }
    const recent = await Message.find({ companyId: conversation.companyId, conversationId: conversation._id }).sort({ enviadaEm: -1 }).limit(6).select("conteudo").lean()
    return recent.some((message) => looksLikePriceQuestion((message.conteudo as { texto?: string } | undefined)?.texto))
}

export async function applyOptOut(input: {
    companyId: string
    contact: IContact
    conversation: IConversation
    kind: OptOutKind
    messageId: Types.ObjectId | null
    userId?: string | null
    motivo?: "descadastro" | "consentimento" | "manual"
}) {
    const motivo = input.motivo ?? (input.kind === "consentimento" ? "consentimento" : "descadastro")
    const now = new Date()
    if (input.contact.clientId) {
        await Client.updateOne(
            { _id: input.contact.clientId, companyId: input.companyId, optOut: null },
            { $set: { optOut: { em: now, motivo, origemMensagemId: input.messageId } }, _auditContext: { userId: input.userId ?? SYSTEM_USER } },
        )
        await onOptOut(input.companyId, input.contact.clientId)
    } else {
        await Contact.updateOne({ _id: input.contact._id, companyId: input.companyId }, { $set: { optOutEm: now } })
        await onContactOptOut(input.companyId, input.contact._id)
    }
    await recordConversationEvent({ companyId: input.companyId, conversationId: input.conversation._id, tipo: input.kind === "consentimento" ? "consentimento" : "opt_out", dados: { motivo }, userId: input.userId ?? null })
    await recordAudit({
        companyId: input.companyId,
        userId: input.userId ?? SYSTEM_USER,
        entidade: input.contact.clientId ? "Cliente" : "Contato",
        entidadeId: String(input.contact.clientId ?? input.contact._id),
        acao: "OPT_OUT",
        depois: { motivo, conversationId: String(input.conversation._id) },
    })
}

/** Origem do contato para a resposta de consentimento: campanha de origem do lead ou do disparo. */
export async function optOutOrigin(companyId: string, clientId: Types.ObjectId | null): Promise<string | null> {
    if (!clientId) return null
    const lead = await Lead.findOne({ companyId, clientId, campanhaOrigemId: { $ne: null } }).sort({ ultimaMovimentacaoEm: -1 }).select("campanhaOrigemId").lean()
    const campaignId = lead?.campanhaOrigemId ?? (await CampaignRecipient.findOne({ companyId, clientId }).sort({ _id: -1 }).select("campaignId").lean())?.campaignId
    if (!campaignId) return null
    const campaign = await Campaign.findOne({ _id: campaignId, companyId }).select("nome").lean()
    return campaign?.nome ?? null
}
