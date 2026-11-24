import { Types } from "mongoose"
import { Campaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { loggerFor } from "@/lib/logger"
import { WHATSAPP_NOT_CONFIGURED, WHATSAPP_NUMBER_INACTIVE } from "@/features/whatsapp/constants"

/** Status de campanha com envios ainda por fazer. */
export const DISPATCHING_STATUSES = ["agendada", "em_disparo", "pausada"] as const

export const CAMPAIGN_NUMBER_REMOVED_MESSAGE = "O número de envio da campanha foi removido."
export const CAMPAIGN_NUMBER_INACTIVE_MESSAGE = "O número de envio da campanha foi desativado."

export type CampaignNumberLoss = "removido" | "desativado"

const LOSS: Record<CampaignNumberLoss, { code: string; message: string }> = {
    removido: { code: WHATSAPP_NOT_CONFIGURED, message: CAMPAIGN_NUMBER_REMOVED_MESSAGE },
    desativado: { code: WHATSAPP_NUMBER_INACTIVE, message: CAMPAIGN_NUMBER_INACTIVE_MESSAGE },
}

/**
 * Número de envio removido ou desativado (Configurações › WhatsApp, ZC-37): os destinatários pendentes das
 * campanhas agendadas, em envio ou pausadas DESSE número falham com o motivo e a campanha conclui os envios.
 * Campanhas de outros números seguem. `numberId` nulo = campanhas sem número (gravadas antes dos vários números).
 */
export async function failPendingCampaignsOfNumber(companyId: string, numberId: string | null, loss: CampaignNumberLoss, now = new Date()): Promise<number> {
    const companyObjectId = new Types.ObjectId(companyId)
    const { code, message } = LOSS[loss]
    const numberFilter = numberId ? new Types.ObjectId(numberId) : null
    const campaigns = await Campaign.find({ companyId: companyObjectId, whatsappNumberId: numberFilter, status: { $in: DISPATCHING_STATUSES } })
        .select({ _id: 1, status: 1 })
        .lean()
    for (const campaign of campaigns) {
        await CampaignRecipient.updateMany(
            { companyId: companyObjectId, campaignId: campaign._id, status: "pendente" },
            { $set: { status: "falha", falha: { code, motivo: message, metaCode: null } } },
        )
        await Campaign.updateOne(
            { _id: campaign._id, companyId: companyObjectId, status: campaign.status },
            { $set: { status: "concluida", "disparo.concluidoEm": now, "disparo.motivoConclusao": message, "disparo.lease": null, "disparo.pausa": null, "disparo.atualizadoEm": now } },
        )
        await publishCompanyEvent({ companyId, filialId: null, event: "campaign-updated", payload: { campaignId: String(campaign._id), status: "concluida" } })
    }
    if (campaigns.length) loggerFor({ companyId }).warn({ campanhas: campaigns.length, numberId, motivo: loss }, "[campanhas] Número de envio indisponível: envios pendentes falharam")
    return campaigns.length
}
