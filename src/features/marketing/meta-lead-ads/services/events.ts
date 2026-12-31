import type { Types } from "mongoose"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { companyMarketingChannel, companyMarketingReceiptsChannel, publishToChannels } from "@/lib/pusher/channels"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import { publishLeadOrigin } from "../../services/events"
import { LEAD_ADS_UPDATED_EVENT } from "../constants"

/** Páginas ou formulários mudaram: avisa quem consulta a configuração de Marketing. Sem nenhum dado no evento. */
export async function publishLeadAdsUpdated(companyId: string): Promise<void> {
    await publishToChannels([companyMarketingChannel(companyId)], LEAD_ADS_UPDATED_EVENT, {}, companyId)
}

/**
 * Um recebimento mudou: avisa quem alcança a empresa inteira. Quem tem limite de filial ou carteira só vê o que virou
 * oportunidade ao alcance dele, então é avisado pelo evento da própria oportunidade, no canal da filial dela.
 */
export async function publishReceiptsUpdated(companyId: string, leadId?: Types.ObjectId | null): Promise<void> {
    await publishToChannels([companyMarketingReceiptsChannel(companyId)], LEAD_ADS_UPDATED_EVENT, {}, companyId)
    const lead = leadId ? ((await Lead.findOne({ ...leadOrSurvivor(leadId), companyId }).select("_id companyId filialId").lean()) as Pick<ILead, "_id" | "companyId" | "filialId"> | null) : null
    if (lead) await publishLeadOrigin(lead)
}
