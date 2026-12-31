import { Types, type ClientSession } from "mongoose"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { refreshLeadOrigin } from "./journey-query"

/** Autorização encerrada: bloqueia as interações que ela cobria, apaga as evidências e corrige os leads. Devolve os que mudaram, inclusive só no vínculo. */
export async function closeInteractions(companyId: string, consentIds: readonly Types.ObjectId[], em: Date, session?: ClientSession): Promise<ILead[]> {
    if (consentIds.length === 0) return []
    const where = { companyId: new Types.ObjectId(companyId), consentId: { $in: [...consentIds] } }
    const docs = (await MarketingInteraction.find({ ...where, bloqueadaEm: null }, "leadId", { session }).lean()) as Array<{ leadId: Types.ObjectId }>
    await MarketingInteraction.updateMany({ ...where, bloqueadaEm: null }, { $set: { bloqueadaEm: em } }, { session })
    await MarketingEvidence.deleteMany(where, { session })
    // A visita coberta por outra autorização continua; só o vínculo com a conversa deixa de valer (ZC-97).
    const linked = { companyId: where.companyId, "vinculo.consentId": where.consentId }
    const unlinked = (await MarketingInteraction.find(linked, "leadId", { session }).lean()) as Array<{ leadId: Types.ObjectId }>
    if (unlinked.length > 0) await MarketingInteraction.updateMany(linked, { $set: { vinculo: null } }, { session })
    const changed: ILead[] = []
    for (const leadId of new Set(docs.map((doc) => String(doc.leadId)))) {
        const lead = await refreshLeadOrigin(companyId, new Types.ObjectId(leadId), { session, now: em })
        if (lead) changed.push(lead)
    }
    // O vínculo aparece na jornada, mas não no resumo: sem isto, a jornada aberta não saberia que ele deixou de valer.
    const known = new Set(changed.map((lead) => String(lead._id)))
    const silent = [...new Set(unlinked.map((doc) => String(doc.leadId)))].filter((id) => !known.has(id)).map((id) => new Types.ObjectId(id))
    if (silent.length > 0) changed.push(...((await Lead.find({ _id: { $in: silent }, companyId: where.companyId }, null, { session }).lean()) as ILead[]))
    return changed
}
