import type { Types } from "mongoose"
import { Campaign, type ICampaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient, type ICampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { findSentTemplate } from "@/features/whatsapp/templates/template-service"
import { loadRecipientContexts } from "../services/dispatch-data"
import type { CampaignTemplateValue } from "../utils/template-variables"
import { buildCampaignBase, renderFor } from "./message-builder"
import { applyRecipientSent } from "./recipient-sent"

/**
 * Aceite da Meta recuperado fora do ciclo que enviou (webhook antes do vínculo ou reserva vencida na retomada):
 * registra a mensagem na conversa do número da campanha e o lead de origem `campanha`, sem reenviar. Reentrega
 * segura (mensagem única por wamid; lead em andamento reaproveitado).
 */
export async function completeAcceptedRecipient(companyId: Types.ObjectId | string, recipientId: Types.ObjectId | string, providerMessageId: string, sentAt: Date): Promise<void> {
    const recipient = (await CampaignRecipient.findOne({ _id: recipientId, companyId, providerMessageId }).lean()) as ICampaignRecipient | null
    if (!recipient) return
    const campaign = (await Campaign.findOne({ _id: recipient.campaignId, companyId }).lean()) as ICampaign | null
    const value = campaign?.template as CampaignTemplateValue | null
    if (!campaign || !value?.templateId) return
    const template = await findSentTemplate(String(companyId), campaign.whatsappNumberId ? String(campaign.whatsappNumberId) : null, value.templateId)
    const [context] = await loadRecipientContexts(String(companyId), [recipient])
    const texto = template && context ? renderFor(await buildCampaignBase(campaign, template), context.data) : value.nome
    await applyRecipientSent({ campaign, recipient, providerMessageId, texto, sentAt })
}
