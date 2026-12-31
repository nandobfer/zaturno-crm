import { Types, type ClientSession } from "mongoose"
import type { ILead } from "@/lib/db/models/Lead"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingWebConversionEvidence } from "@/lib/db/models/MarketingWebConversionEvidence"
import { refreshLeadOrigin } from "./journey-query"

/** Autorização encerrada: bloqueia as interações que ela cobria, apaga as evidências e corrige os leads. Devolve os que mudaram. */
export async function closeInteractions(companyId: string, consentIds: readonly Types.ObjectId[], em: Date, session?: ClientSession): Promise<ILead[]> {
    if (consentIds.length === 0) return []
    const where = { companyId: new Types.ObjectId(companyId), consentId: { $in: [...consentIds] } }
    const docs = (await MarketingInteraction.find({ ...where, bloqueadaEm: null }, "leadId", { session }).lean()) as Array<{ leadId: Types.ObjectId }>
    await MarketingInteraction.updateMany({ ...where, bloqueadaEm: null }, { $set: { bloqueadaEm: em } }, { session })
    await MarketingEvidence.deleteMany(where, { session })
    // Os sinais do envio dependem das duas finalidades: encerrar qualquer uma os apaga (ZC-99).
    const submissoes = (await MarketingConsent.distinct("submissaoId", { companyId: where.companyId, _id: { $in: [...consentIds] }, submissaoId: { $type: "objectId" } }, { session })) as Types.ObjectId[]
    await MarketingWebConversionEvidence.deleteMany({ companyId: where.companyId, $or: [{ consentId: where.consentId }, { submissaoId: { $in: submissoes } }] }, { session })
    const changed: ILead[] = []
    for (const leadId of new Set(docs.map((doc) => String(doc.leadId)))) {
        const lead = await refreshLeadOrigin(companyId, new Types.ObjectId(leadId), { session, now: em })
        if (lead) changed.push(lead)
    }
    return changed
}
