import { Types } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import type { ILead } from "@/lib/db/models/Lead"
import { companyAllChannel, companyBranchChannel, publishCompanyEvent, publishToChannels } from "@/lib/pusher/channels"
import { MARKETING_UPDATED_EVENT } from "../constants"

/** Configuração de Marketing ou política alterada: todos os canais de lista da empresa, sem dado de contato. */
export async function publishMarketingUpdated(companyId: string): Promise<void> {
    const branches = (await Branch.find({ companyId: new Types.ObjectId(companyId) }).select("_id").lean()) as Array<{ _id: Types.ObjectId }>
    await publishToChannels([companyAllChannel(companyId), ...branches.map((branch) => companyBranchChannel(companyId, String(branch._id)))], MARKETING_UPDATED_EVENT, {}, companyId)
}

/** Origem ou autorização do lead mudou: o funil, a ficha e a jornada consultam de novo. */
export async function publishLeadOrigin(lead: Pick<ILead, "_id" | "companyId" | "filialId">): Promise<void> {
    await publishCompanyEvent({ companyId: String(lead.companyId), filialId: lead.filialId ? String(lead.filialId) : null, event: "lead-updated", payload: { leadId: String(lead._id), marketing: true } })
}
