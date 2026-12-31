import type { Types } from "mongoose"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { companyMarketingChannel, publishToChannels } from "@/lib/pusher/channels"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import { LEAD_ADS_UPDATED_EVENT } from "../constants"
import { receiptAudience } from "./audience"

/** Páginas ou formulários mudaram: avisa quem consulta a configuração de Marketing. Sem nenhum dado no evento. */
export async function publishLeadAdsUpdated(companyId: string): Promise<void> {
    await publishToChannels([companyMarketingChannel(companyId)], LEAD_ADS_UPDATED_EVENT, {}, companyId)
}

/** Um recebimento mudou: avisa só quem o alcança na consulta (`receiptAudience`). Sem nenhum dado no evento. */
export async function publishReceiptsUpdated(companyId: string, leadId?: Types.ObjectId | null): Promise<void> {
    const lead = leadId ? ((await Lead.findOne({ ...leadOrSurvivor(leadId), companyId }).select("filialId responsavelId").lean()) as Pick<ILead, "filialId" | "responsavelId"> | null) : null
    await publishToChannels(receiptAudience(companyId, lead), LEAD_ADS_UPDATED_EVENT, {}, companyId)
}
