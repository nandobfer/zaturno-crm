import { Types } from "mongoose"
import { Campaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { WhatsAppSendAttempt } from "@/lib/db/models/WhatsAppSendAttempt"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { loggerFor } from "@/lib/logger"
import { WHATSAPP_NOT_CONFIGURED, WHATSAPP_NUMBER_INACTIVE } from "@/features/whatsapp/constants"
import { recipientKey } from "./send-state"
import { completeAcceptedRecipient } from "./accepted-recipient"

/** Status de campanha com envios ainda por fazer. */
export const DISPATCHING_STATUSES = ["agendada", "em_disparo", "pausada"] as const

export const CAMPAIGN_NUMBER_REMOVED_MESSAGE = "O número de envio da campanha foi removido."
export const CAMPAIGN_NUMBER_INACTIVE_MESSAGE = "O número de envio da campanha foi desativado."

export type CampaignNumberLoss = "removido" | "desativado"

export const NUMBER_LOSS_MESSAGES = [CAMPAIGN_NUMBER_REMOVED_MESSAGE, CAMPAIGN_NUMBER_INACTIVE_MESSAGE]

const LOSS: Record<CampaignNumberLoss, { code: string; message: string }> = {
    removido: { code: WHATSAPP_NOT_CONFIGURED, message: CAMPAIGN_NUMBER_REMOVED_MESSAGE },
    desativado: { code: WHATSAPP_NUMBER_INACTIVE, message: CAMPAIGN_NUMBER_INACTIVE_MESSAGE },
}

/**
 * Número de envio removido ou desativado (Configurações › WhatsApp, ZC-37): os destinatários pendentes das
 * campanhas agendadas, em envio ou pausadas DESSE número falham com o motivo e a campanha conclui os envios.
 * Campanhas de outros números seguem. `numberId` nulo = campanhas sem número (gravadas antes dos vários números).
 */
export async function failPendingCampaignsOfNumber(companyId: string, numberId: string | null, loss: CampaignNumberLoss, now = new Date(), campaignId?: Types.ObjectId): Promise<number> {
    const companyObjectId = new Types.ObjectId(companyId)
    const { code, message } = LOSS[loss]
    const numberFilter = numberId ? new Types.ObjectId(numberId) : null
    const campaigns = await Campaign.find({ companyId: companyObjectId, whatsappNumberId: numberFilter, status: { $in: DISPATCHING_STATUSES }, ...(campaignId ? { _id: campaignId } : {}) })
        .select({ _id: 1, "disparo.motivoConclusao": 1 })
        .lean()
    for (const campaign of campaigns) {
        const reason = campaign.disparo?.motivoConclusao
        const failure = reason === CAMPAIGN_NUMBER_INACTIVE_MESSAGE ? LOSS.desativado : reason === CAMPAIGN_NUMBER_REMOVED_MESSAGE ? LOSS.removido : { code, message }
        await Campaign.updateOne(
            { _id: campaign._id, companyId: companyObjectId, status: { $in: DISPATCHING_STATUSES }, "disparo.motivoConclusao": { $nin: NUMBER_LOSS_MESSAGES } },
            { $set: { "disparo.motivoConclusao": message } },
        )
        const pending = { companyId: companyObjectId, campaignId: campaign._id, status: "pendente" } as const
        const failed = { status: "falha", falha: { code: failure.code, motivo: failure.message, metaCode: null } } as const
        await CampaignRecipient.updateMany({ ...pending, "envio.reservadoAte": null }, { $set: failed })
        // Antes de falhar uma reserva vencida, procurar o aceite durável pela chave da tentativa.
        const expired = await CampaignRecipient.find({ ...pending, "envio.reservadoAte": { $ne: null, $lte: now } }).select({ _id: 1, envio: 1 }).lean()
        for (const recipient of expired) {
            const key = recipientKey(campaign._id, recipient)
            const attempt = await WhatsAppSendAttempt.findOne({ companyId: companyObjectId, idempotencyKey: key, state: "completed", "result.status": "sent" })
                .select({ result: 1, updatedAt: 1 }).lean()
            const providerMessageId = attempt?.result?.providerMessageId
            const reconciled = await CampaignRecipient.updateOne(
                { ...pending, _id: recipient._id, "envio.reservadoAte": recipient.envio?.reservadoAte, "envio.seq": recipient.envio?.seq ?? null },
                { $set: providerMessageId ? { status: "enviado", providerMessageId, enviadoEm: attempt.updatedAt, envioIniciadoEm: attempt.result?.chamadaEm ?? null, envioAceitoEm: attempt.result?.aceitoEm ?? null, falha: null, "envio.chave": key, "envio.reservadoAte": null, "envio.tentativas": (recipient.envio?.tentativas ?? 0) + 1 } : { ...failed, "envio.reservadoAte": null } },
            )
            if (providerMessageId && reconciled.modifiedCount) await completeAcceptedRecipient(companyObjectId, recipient._id, providerMessageId, attempt.updatedAt)
        }
        if (await CampaignRecipient.countDocuments(pending)) continue
        const done = await Campaign.updateOne(
            { _id: campaign._id, companyId: companyObjectId, status: { $in: DISPATCHING_STATUSES } },
            { $set: { status: "concluida", "disparo.concluidoEm": now, "disparo.lease": null, "disparo.pausa": null, "disparo.atualizadoEm": now } },
        )
        if (done.modifiedCount) await publishCompanyEvent({ companyId, filialId: null, event: "campaign-updated", payload: { campaignId: String(campaign._id), status: "concluida" } })
    }
    if (campaigns.length) loggerFor({ companyId }).warn({ campanhas: campaigns.length, numberId, motivo: loss }, "[campanhas] Número de envio indisponível: envios pendentes falharam")
    return campaigns.length
}
