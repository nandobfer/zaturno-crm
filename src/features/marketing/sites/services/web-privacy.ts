import { Types, type ClientSession } from "mongoose"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { MarketingTransfer } from "@/lib/db/models/MarketingTransfer"
import { MarketingWebManifestation } from "@/lib/db/models/MarketingWebManifestation"
import { addDays } from "../../utils/expiration"
import { RETENTION_MAX_DAYS } from "../../constants"
import { fingerprintIfAvailable } from "./signing"

/** O comprovante deixa de valer nesta empresa, inclusive para envios que ainda vão chegar. */
export async function blockManifestations(companyId: string, ids: readonly string[], em: Date, session?: ClientSession): Promise<void> {
    const company = new Types.ObjectId(companyId)
    for (const manifestacaoId of new Set(ids)) {
        await MarketingWebManifestation.updateOne({ companyId: company, manifestacaoId }, { $set: { revogadaEm: em, expiraEm: addDays(em, RETENTION_MAX_DAYS) } }, { upsert: true, session })
        await MarketingTransfer.deleteMany({ companyId: company, $or: [{ manifestacaoId }, { resgatadoPor: manifestacaoId }] }, { session })
    }
}

const DISCARDED = { "atribuicao.estado": "descartada", "atribuicao.dados": null } as const

/**
 * Recusa, revogação ou eliminação do contato: a origem dos envios dele, já associada ou ainda na fila, é descartada e os
 * comprovantes deixam de valer. O navegador do visitante ainda guarda as visitas: sem isto, um envio novo as traria de volta.
 */
export async function discardWebOrigins(input: { companyId: string; contactId: Types.ObjectId; ate: Date; em: Date }, session?: ClientSession): Promise<void> {
    const { companyId, contactId, ate, em } = input
    const company = new Types.ObjectId(companyId)
    const contact = (await Contact.findOne({ _id: contactId, companyId: company }, "celular", { session }).lean()) as Pick<IContact, "celular"> | null
    const telefoneHash = contact?.celular ? fingerprintIfAvailable("telefone", companyId, contact.celular) : null
    const owner = telefoneHash ? { $or: [{ contactId }, { contactId: null, telefoneHash }] } : { contactId }
    const where = { companyId: company, recebidaEm: { $lte: ate }, ...owner }
    const pending = await MarketingSubmission.distinct("atribuicao.manifestacaoId", { ...where, "atribuicao.manifestacaoId": { $type: "string" } }, { session })
    const used = await MarketingConsent.distinct("manifestacaoId", { companyId: company, contactId, manifestacaoId: { $type: "string" }, manifestadaEm: { $lte: ate } }, { session })
    await MarketingSubmission.updateMany(where, { $set: DISCARDED }, { session })
    await blockManifestations(companyId, [...pending, ...used].filter((id): id is string => typeof id === "string"), em, session)
}

/** Descarta a origem dos envios de um comprovante. */
export async function discardByManifestation(companyId: string, manifestacaoId: string, em: Date, session?: ClientSession): Promise<void> {
    await MarketingSubmission.updateMany({ companyId: new Types.ObjectId(companyId), "atribuicao.manifestacaoId": manifestacaoId }, { $set: DISCARDED }, { session })
    await blockManifestations(companyId, [manifestacaoId], em, session)
}
