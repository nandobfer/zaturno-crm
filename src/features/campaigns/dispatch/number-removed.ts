import { Types } from "mongoose"
import { Campaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { loggerFor } from "@/lib/logger"
import { WHATSAPP_NOT_CONFIGURED, WHATSAPP_NOT_CONFIGURED_MESSAGE } from "@/features/whatsapp/constants"

/** Status de campanha com envios ainda por fazer. */
export const DISPATCHING_STATUSES = ["agendada", "em_disparo", "pausada"] as const

/**
 * Número removido (Configurações › WhatsApp): os destinatários pendentes das campanhas agendadas, em
 * envio ou pausadas falham com o motivo "não configurado" e a campanha conclui os envios.
 */
export async function failPendingCampaignsWithoutNumber(companyId: string, now = new Date()): Promise<number> {
    const companyObjectId = new Types.ObjectId(companyId)
    const campaigns = await Campaign.find({ companyId: companyObjectId, status: { $in: DISPATCHING_STATUSES } }).select({ _id: 1, status: 1 }).lean()
    for (const campaign of campaigns) {
        await CampaignRecipient.updateMany(
            { companyId: companyObjectId, campaignId: campaign._id, status: "pendente" },
            { $set: { status: "falha", falha: { code: WHATSAPP_NOT_CONFIGURED, message: WHATSAPP_NOT_CONFIGURED_MESSAGE, retryable: false }, "envio.reservadoAte": null } },
        )
        await Campaign.updateOne(
            { _id: campaign._id, companyId: companyObjectId, status: campaign.status },
            { $set: { status: "concluida", "disparo.concluidoEm": now, "disparo.motivoConclusao": WHATSAPP_NOT_CONFIGURED_MESSAGE, "disparo.lease": null, "disparo.pausa": null, "disparo.atualizadoEm": now } },
        )
        await publishCompanyEvent({ companyId, filialId: null, event: "campaign-updated", payload: { campaignId: String(campaign._id), status: "concluida" } })
    }
    if (campaigns.length) loggerFor({ companyId }).warn({ campanhas: campaigns.length }, "[campanhas] Número removido: envios pendentes falharam")
    return campaigns.length
}
