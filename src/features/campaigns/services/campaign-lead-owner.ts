import type { Types } from "mongoose"
import { Campaign, type ICampaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { reassignOpenLeads, SYSTEM_ACTOR } from "@/features/conversations/services/portfolio-effects"

/**
 * Lead da campanha "Agente Atendente" (ZC-90; só nesse modo): ele nasce sem responsável e vai para quem recebeu a conversa — na
 * passagem do agente ou quando a resposta cai na regra da carteira. Vale o lead VINCULADO ao destinatário da campanha
 * (`CampaignRecipient.leadId`, inclusive o lead em andamento reaproveitado de outra campanha), só se ainda estiver em
 * andamento e sem responsável (a guarda vale na gravação). No Bolsão nada muda: quem assumir leva o lead, como sempre.
 */
export async function assignCampaignLeadsToConversationOwner(companyId: string, conversationId: Types.ObjectId | string, campanhaId: Types.ObjectId | string | null | undefined): Promise<number> {
    if (!campanhaId) return 0
    // Só a campanha "Agente Atendente": nas outras o lead já nasce (ou foi reaproveitado) com o responsável da regra delas.
    const campaign = (await Campaign.findOne({ _id: campanhaId, companyId }).select("alocacao").lean()) as Pick<ICampaign, "alocacao"> | null
    if (campaign?.alocacao?.modo !== "agente") return 0
    const conversation = (await Conversation.findOne({ _id: conversationId, companyId }).select("responsavelId clientId contactId").lean()) as Pick<IConversation, "responsavelId" | "clientId" | "contactId"> | null
    if (!conversation?.responsavelId) return 0
    const recipients = (await CampaignRecipient.find({ companyId, campaignId: campanhaId, contactId: conversation.contactId, leadId: { $ne: null } }).select("leadId").lean()) as Array<{ leadId?: Types.ObjectId | null }>
    const leadIds = [...new Set(recipients.flatMap((recipient) => (recipient.leadId ? [String(recipient.leadId)] : [])))]
    if (!leadIds.length) return 0
    return reassignOpenLeads(companyId, { clientId: conversation.clientId ?? null, contactId: conversation.contactId }, String(conversation.responsavelId), SYSTEM_ACTOR, { onlyUnassignedIds: leadIds })
}

/** Resposta a uma campanha (`Message.campanhaId`, gravado por `recordCampaignReply`) que caiu na regra da carteira. */
export async function assignCampaignLeadsOfReply(companyId: string, conversationId: Types.ObjectId | string, messageId: Types.ObjectId | string): Promise<number> {
    const message = (await Message.findOne({ _id: messageId, companyId }).select("campanhaId").lean()) as Pick<IMessage, "campanhaId"> | null
    return assignCampaignLeadsToConversationOwner(companyId, conversationId, message?.campanhaId ?? null)
}
