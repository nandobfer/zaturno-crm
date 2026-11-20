import type { Types } from "mongoose"
import { Campaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { loggerFor } from "@/lib/logger"
import type { CampaignStatus } from "../constants"

/** Campanhas aprovadas que ainda têm envios pela frente. */
const ACTIVE_DISPATCH_STATUSES: readonly CampaignStatus[] = ["agendada", "em_disparo", "pausada"]

/**
 * Opt-out durante o disparo (EVO-05-R09): o cliente sai das campanhas em andamento em que ainda está
 * pendente (destinatário `excluido`, motivo `opt_out`). Nunca derruba o opt-out: falha só é registrada.
 */
export async function removeClientFromActiveCampaigns(companyId: string, clientId: Types.ObjectId | string): Promise<number> {
    const log = loggerFor({ companyId, service: "campaigns.opt-out" })
    const pending = await CampaignRecipient.find({ companyId, clientId, status: "pendente" }).select("_id campaignId").lean()
    if (!pending.length) return 0
    const campaigns = await Campaign.find({ companyId, _id: { $in: [...new Set(pending.map((item) => String(item.campaignId)))] }, status: { $in: [...ACTIVE_DISPATCH_STATUSES] } })
        .select("_id")
        .lean()
    let removed = 0
    for (const campaign of campaigns) {
        const ids = pending.filter((item) => String(item.campaignId) === String(campaign._id)).map((item) => item._id)
        try {
            const result = await CampaignRecipient.updateMany({ companyId, _id: { $in: ids }, status: "pendente" }, { $set: { status: "excluido", motivoExclusao: "opt_out" } })
            removed += result.modifiedCount
        } catch (error) {
            log.error({ campaignId: String(campaign._id), err: error }, "[campaigns] Falha ao retirar cliente em opt-out da campanha")
        }
    }
    if (removed) log.info({ clientId: String(clientId), removed }, "[campaigns] Cliente em opt-out retirado das campanhas em andamento")
    return removed
}
