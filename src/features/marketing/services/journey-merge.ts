import { Types, type ClientSession } from "mongoose"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { MarketingConsent, type IMarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionEvidence } from "@/lib/db/models/MarketingConversionEvidence"
import { MarketingWebConversionEvidence } from "@/lib/db/models/MarketingWebConversionEvidence"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { MarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { MarketingWhatsAppReference } from "@/lib/db/models/MarketingWhatsAppReference"
import { Message } from "@/lib/db/models/Message"
import { CONSENT_PURPOSES } from "../constants"
import { consentScope, currentConsent } from "../utils/eligibility"
import { closeInteractions } from "./consent-effects"
import { lockContactConsents } from "./consent-service"
import { refreshLeadOrigin } from "./journey-query"
import { closeConversions } from "../conversions/services/conversion-privacy"
import { mergeConversions } from "../conversions/services/occurrence-merge"
import { getRetentionPolicy } from "./policy-service"

/**
 * Jornada na vinculação e na mescla (ZC-93). Só troca referências: marcos, vencimentos e versão da política ficam como
 * estavam, então unir registros nunca reinicia um prazo.
 */

/** O lead temporário vira o do cliente. */
export async function linkJourney(companyId: string, leadId: Types.ObjectId, target: { clientId: Types.ObjectId; contactId: Types.ObjectId }, session?: ClientSession): Promise<void> {
    await MarketingInteraction.updateMany({ companyId: new Types.ObjectId(companyId), leadId }, { $set: target }, { session })
}

/** O lead temporário é absorvido: a aquisição do sobrevivente continua sendo a dele. */
export async function mergeJourney(companyId: string, from: Types.ObjectId, to: { leadId: Types.ObjectId; clientId: Types.ObjectId | null }, session?: ClientSession): Promise<void> {
    const company = new Types.ObjectId(companyId)
    await MarketingInteraction.updateMany({ companyId: company, leadId: from }, { $set: { leadId: to.leadId, clientId: to.clientId, natureza: "posterior" } }, { session })
    await Message.updateMany({ companyId: company, "marketing.estado": "pendente", "marketing.leadId": from }, { $set: { "marketing.leadId": to.leadId } }, { session })
    await mergeConversions(companyId, from, to.leadId, session)
    await refreshLeadOrigin(companyId, to.leadId, { session })
}

/** Conversas do mesmo número unidas: as interações seguem a conversa que ficou. */
export async function mergeConversationJourney(companyId: string, from: Types.ObjectId, to: Types.ObjectId, session?: ClientSession): Promise<void> {
    const where = { companyId: new Types.ObjectId(companyId), conversationId: from }
    await MarketingInteraction.updateMany(where, { $set: { conversationId: to } }, { session })
    await MarketingConversionEvidence.updateMany(where, { $set: { conversationId: to } }, { session })
}

/** A eliminação pedida por um lado vale para o contato que fica. Chamada ANTES de apagar o de origem, na mesma transação. */
export async function carryErasure(companyId: string, from: Types.ObjectId, to: Types.ObjectId, session?: ClientSession): Promise<void> {
    const source = (await Contact.findOne({ _id: from, companyId }, "marketingEliminadoEm", { session }).lean()) as Pick<IContact, "marketingEliminadoEm"> | null
    if (source?.marketingEliminadoEm) await Contact.updateOne({ _id: to, companyId }, { $max: { marketingEliminadoEm: source.marketingEliminadoEm } }, { session })
}

/**
 * Contatos unidos: as manifestações do contato removido ficam no histórico como herdadas (não autorizam nada para o
 * outro). Se um lado autorizava e o outro recusou ou revogou, a autorização fica bloqueada até uma manifestação nova.
 */
export async function mergeContactMarketing(companyId: string, from: Types.ObjectId, to: Types.ObjectId, session?: ClientSession, now = new Date()): Promise<void> {
    const company = new Types.ObjectId(companyId)
    await lockContactConsents(companyId, to, session)
    const consents = (await MarketingConsent.find({ companyId: company, contactId: { $in: [from, to] } }, null, { session }).lean()) as IMarketingConsent[]
    if (consents.length > 0) {
        const policy = await getRetentionPolicy()
        for (const finalidade of CONSENT_PURPOSES) {
            const sides = [from, to].map((id) => currentConsent(consents.filter((item) => item.finalidade === finalidade && String(item.contactId) === String(id)), policy, now))
            const denied = sides.some((side) => side.estado === "recusada" || side.estado === "revogada" || side.conflito)
            const ids = consents.filter((item) => item.finalidade === finalidade && item.estado === "autorizada").map((item) => item._id)
            // Conta também a autorização dada no site, que não decide a situação geral (ZC-94).
            const granted = sides.some((side) => side.estado === "autorizada") || consents.some((item) => item.finalidade === finalidade && item.estado === "autorizada" && consentScope(item))
            if (!denied || !granted) continue
            await MarketingConsent.updateMany({ _id: { $in: ids }, companyId: company }, { $set: { conflitoEm: now } }, { session })
            await closeInteractions(companyId, ids, now, session)
            await closeConversions(companyId, ids, "autorizacao_em_conflito", session)
        }
        await MarketingConsent.updateMany({ companyId: company, contactId: from }, { $set: { contactId: to, herdada: true } }, { session })
    }
    await MarketingInteraction.updateMany({ companyId: company, contactId: from }, { $set: { contactId: to } }, { session })
    await MarketingSubmission.updateMany({ companyId: company, contactId: from }, { $set: { contactId: to } }, { session })
    await MarketingSubmission.updateMany({ companyId: company, contatoEscolhidoId: from }, { $set: { contatoEscolhidoId: to } }, { session })
    await MarketingWhatsAppReference.updateMany({ companyId: company, contactId: from }, { $set: { contactId: to } }, { session })
    await MarketingConversion.updateMany({ companyId: company, contactId: from }, { $set: { contactId: to } }, { session })
    await MarketingMetaReceipt.updateMany({ companyId: company, contactId: from }, { $set: { contactId: to } }, { session })
    await MarketingConversionEvidence.updateMany({ companyId: company, contactId: from }, { $set: { contactId: to } }, { session })
    await MarketingEvidence.updateMany({ companyId: company, contactId: from }, { $set: { contactId: to } }, { session })
    await MarketingWebConversionEvidence.updateMany({ companyId: company, contactId: from }, { $set: { contactId: to } }, { session })
}
