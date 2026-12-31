import { Types, type ClientSession } from "mongoose"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { MarketingTransfer } from "@/lib/db/models/MarketingTransfer"
import { MarketingWhatsAppReference } from "@/lib/db/models/MarketingWhatsAppReference"
import { Conversation } from "@/lib/db/models/Conversation"
import { Message } from "@/lib/db/models/Message"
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
        await MarketingWhatsAppReference.updateMany({ companyId: company, manifestacoes: manifestacaoId, estado: "pendente" }, { $set: { estado: "revogada", dados: null } }, { session })
    }
}

const DISCARDED = { "atribuicao.estado": "descartada", "atribuicao.dados": null } as const

/** Comprovantes usados pelo contato, nos envios já associados e nos que ainda estão na fila. */
async function manifestationsOf({ companyId, contactId, ate }: { companyId: string; contactId: Types.ObjectId; ate: Date }, session?: ClientSession) {
    const company = new Types.ObjectId(companyId)
    const contact = (await Contact.findOne({ _id: contactId, companyId: company }, "celular", { session }).lean()) as Pick<IContact, "celular"> | null
    const telefoneHash = contact?.celular ? fingerprintIfAvailable("telefone", companyId, contact.celular) : null
    const owner = telefoneHash ? { $or: [{ contactId }, { contactId: null, telefoneHash }] } : { contactId }
    const where = { companyId: company, recebidaEm: { $lte: ate }, ...owner }
    const pending = await MarketingSubmission.distinct("atribuicao.manifestacaoId", { ...where, "atribuicao.manifestacaoId": { $type: "string" } }, { session })
    const used = await MarketingConsent.distinct("manifestacaoId", { companyId: company, contactId, manifestacaoId: { $type: "string" }, manifestadaEm: { $lte: ate } }, { session })
    const crossed = await MarketingConsent.distinct("manifestacoes", { companyId: company, contactId, referenciaId: { $type: "objectId" }, manifestadaEm: { $lte: ate } }, { session })
    return { where, ids: [...new Set([...pending, ...used, ...crossed].filter((id): id is string => typeof id === "string"))] }
}

/** Recusa ou revogação só do compartilhamento: o Pixel e os sinais param em todo envio destes comprovantes; a origem continua. */
export async function blockSharing(input: { companyId: string; contactId: Types.ObjectId; ate: Date; em: Date }, session?: ClientSession): Promise<void> {
    const { ids } = await manifestationsOf(input, session)
    for (const manifestacaoId of ids) {
        await MarketingWebManifestation.updateOne({ companyId: new Types.ObjectId(input.companyId), manifestacaoId }, { $set: { compartilhamentoRevogadoEm: input.em, expiraEm: addDays(input.em, RETENTION_MAX_DAYS) } }, { upsert: true, session })
    }
}

/**
 * Recusa, revogação ou eliminação do contato: a origem dos envios dele, já associada ou ainda na fila, é descartada e os
 * comprovantes deixam de valer. O navegador do visitante ainda guarda as visitas: sem isto, um envio novo as traria de volta.
 */
export async function discardWebOrigins(input: { companyId: string; contactId: Types.ObjectId; ate: Date; em: Date }, session?: ClientSession): Promise<void> {
    const { where, ids } = await manifestationsOf(input, session)
    await MarketingSubmission.updateMany(where, { $set: DISCARDED }, { session })
    const waiting = await discardCandidates(where.companyId, input.contactId, input.ate, session)
    await blockManifestations(input.companyId, [...ids, ...waiting], input.em, session)
}

/** Referências que chegaram em mensagens do contato e ainda não foram associadas (ZC-97). Devolve as manifestações delas. */
async function discardCandidates(company: Types.ObjectId, contactId: Types.ObjectId, ate: Date, session?: ClientSession): Promise<string[]> {
    const conversations = (await Conversation.find({ companyId: company, contactId }, "_id", { session }).lean()) as Array<{ _id: Types.ObjectId }>
    if (conversations.length === 0) return []
    const where = { companyId: company, conversationId: { $in: conversations.map((item) => item._id) }, "marketing.estado": "pendente", enviadaEm: { $lte: ate } } as const
    const hashes = (await Message.distinct("marketing.referencia.hash", { ...where, "marketing.referencia.hash": { $type: "string" } }, { session })) as string[]
    if (hashes.length === 0) return []
    await Message.updateMany(where, { $set: { "marketing.referencia": null } }, { session })
    return (await MarketingWhatsAppReference.distinct("manifestacoes", { companyId: company, codigoHash: { $in: hashes }, estado: "pendente" }, { session })) as string[]
}

/** Descarta a origem dos envios de um comprovante. */
export async function discardByManifestation(companyId: string, manifestacaoId: string, em: Date, session?: ClientSession): Promise<void> {
    await MarketingSubmission.updateMany({ companyId: new Types.ObjectId(companyId), "atribuicao.manifestacaoId": manifestacaoId }, { $set: DISCARDED }, { session })
    await blockManifestations(companyId, [manifestacaoId], em, session)
}
