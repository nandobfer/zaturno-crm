import { Types } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { companyAllChannel, companyBranchChannel, publishToChannels } from "@/lib/pusher/channels"
import { LEAD_ADS_UPDATED_EVENT } from "../constants"

/** Páginas, formulários ou recebimentos mudaram: as telas da empresa consultam de novo. Sem nenhum dado no evento. */
export async function publishLeadAdsUpdated(companyId: string): Promise<void> {
    const branches = (await Branch.find({ companyId: new Types.ObjectId(companyId) }).select("_id").lean()) as Array<{ _id: Types.ObjectId }>
    await publishToChannels([companyAllChannel(companyId), ...branches.map((branch) => companyBranchChannel(companyId, String(branch._id)))], LEAD_ADS_UPDATED_EVENT, {}, companyId)
}
