import { Types } from "mongoose"
import type { ICampaign } from "@/lib/db/models/Campaign"
import { Lead } from "@/lib/db/models/Lead"
import type { CampaignDispatchDto } from "../types"

const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null)

/** Cópia local do disparo → DTO das telas (lista, detalhe e dashboard). */
export function toDispatchDto(campaign: Pick<ICampaign, "disparo">, leads = 0): CampaignDispatchDto {
    const d = campaign.disparo ?? ({} as ICampaign["disparo"])
    return { iniciadoEm: iso(d.iniciadoEm), concluidoEm: iso(d.concluidoEm), leads }
}

/** Leads criados pelos envios de cada campanha (`campanhaOrigemId`). */
export async function leadsByCampaign(companyId: string, campaignIds: Types.ObjectId[]): Promise<Map<string, number>> {
    if (!campaignIds.length) return new Map()
    const rows = (await Lead.aggregate([
        { $match: { companyId: new Types.ObjectId(companyId), campanhaOrigemId: { $in: campaignIds } } },
        { $group: { _id: "$campanhaOrigemId", total: { $sum: 1 } } },
    ])) as Array<{ _id: Types.ObjectId; total: number }>
    return new Map(rows.map((row) => [String(row._id), row.total]))
}
