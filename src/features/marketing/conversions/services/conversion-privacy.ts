import { Types, type ClientSession } from "mongoose"
import { Appointment } from "@/lib/db/models/Appointment"
import { Conversation } from "@/lib/db/models/Conversation"
import type { IContact } from "@/lib/db/models/Contact"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { LeadEvent } from "@/lib/db/models/LeadEvent"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { MarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingConversionEvidence } from "@/lib/db/models/MarketingConversionEvidence"
import { MarketingConversionRevision } from "@/lib/db/models/MarketingConversionRevision"
import { Message } from "@/lib/db/models/Message"
import { expiredByDate, type RetentionPolicy } from "../../utils/expiration"
import { APPOINTMENT_MARK_PATH, type Impediment } from "../constants"
import { wakeMetaDeliveries } from "../destinations/meta-whatsapp/enqueue"
import { deleteDispatches } from "./meta-dispatch"
import { QUEUE_WRITE } from "./queue"

/** Efeitos da privacidade nas conversões (ZC-95), sempre na transação de quem encerra ou elimina. */

/** Autorizações encerradas: as ocorrências que as usaram ficam bloqueadas e, sem a de atribuição, perdem contato e origem. */
export async function closeConversions(companyId: string, consentIds: readonly Types.ObjectId[], impedimento: Impediment, session?: ClientSession): Promise<ILead[]> {
    if (consentIds.length === 0) return []
    const company = new Types.ObjectId(companyId)
    const ended = new Set(consentIds.map(String))
    const docs = (await MarketingConversion.find({ companyId: company, "autorizacoes.consentId": { $in: [...consentIds] } }, null, { session }).lean()) as IMarketingConversion[]
    for (const doc of docs) {
        const autorizacoes = doc.autorizacoes.filter((item) => !ended.has(String(item.consentId)))
        const attributed = autorizacoes.some((item) => item.finalidade === "atribuicao")
        await MarketingConversion.updateOne(
            { _id: doc._id, companyId: company },
            { $set: { autorizacoes, ...(attributed ? {} : { contactId: null, interacaoId: null }), ...(doc.vigente ? { situacao: "bloqueado" } : {}) }, ...(doc.vigente ? { $addToSet: { impedimentos: impedimento } } : {}) },
            { session },
        )
    }
    // Sem autorização, a comprovação perde o contato; os envios pendentes param já na próxima avaliação.
    const unattributed = docs.filter((doc) => !doc.autorizacoes.some((item) => item.finalidade === "atribuicao" && !ended.has(String(item.consentId))))
    await MarketingConversionEvidence.deleteMany({ companyId: company, conversionId: { $in: unattributed.map((doc) => doc._id) }, canal: "whatsapp" }, { session })
    await wakeMetaDeliveries(company, docs.map((doc) => doc._id), new Date(), session)
    return docs.length > 0 ? ((await Lead.find({ companyId: company, _id: { $in: docs.map((doc) => doc.leadId) } }, "_id companyId filialId", { session }).lean()) as ILead[]) : []
}

/** Leads cuja oportunidade é deste contato: pelo vínculo do lead ou pela mensagem que o criou. */
async function leadsOfContact(company: Types.ObjectId, contact: Pick<IContact, "_id" | "clientId">, session?: ClientSession): Promise<Types.ObjectId[]> {
    const direct = (await Lead.find({ companyId: company, contactId: contact._id }, "_id", { session }).lean()) as Array<Pick<ILead, "_id">>
    if (!contact.clientId) return direct.map((lead) => lead._id)
    const byMessage = (await Lead.find({ companyId: company, clientId: contact.clientId, contactId: null, mensagemOrigemId: { $type: "objectId" } }, "_id mensagemOrigemId", { session }).lean()) as Array<Pick<ILead, "_id" | "mensagemOrigemId">>
    if (byMessage.length === 0) return direct.map((lead) => lead._id)
    const conversations = (await Conversation.find({ companyId: company, contactId: contact._id }, "_id", { session }).lean()) as Array<{ _id: Types.ObjectId }>
    const messages = (await Message.find({ companyId: company, _id: { $in: byMessage.map((lead) => lead.mensagemOrigemId!) }, conversationId: { $in: conversations.map((item) => item._id) } }, "_id", { session }).lean()) as Array<{ _id: Types.ObjectId }>
    const own = new Set(messages.map((message) => String(message._id)))
    return [...direct, ...byMessage.filter((lead) => own.has(String(lead.mensagemOrigemId)))].map((lead) => lead._id)
}

const contactConversions = (company: Types.ObjectId, contactId: Types.ObjectId, leadIds: readonly Types.ObjectId[]) => ({ companyId: company, $or: [{ contactId }, { leadId: { $in: [...leadIds] } }] })

export async function countContactConversions(companyId: string, contact: Pick<IContact, "_id" | "clientId">): Promise<number> {
    const company = new Types.ObjectId(companyId)
    return MarketingConversion.countDocuments(contactConversions(company, contact._id, await leadsOfContact(company, contact)))
}

export async function deleteConversions(ids: readonly Types.ObjectId[], session?: ClientSession): Promise<number> {
    if (ids.length === 0) return 0
    const where = { conversionId: { $in: [...ids] } }
    await MarketingConversionAttempt.deleteMany(where, { session })
    await MarketingConversionEvidence.deleteMany(where, { session })
    await deleteDispatches(ids, session)
    await MarketingConversionDelivery.deleteMany(where, { session })
    await MarketingConversionRevision.deleteMany(where, { session })
    return (await MarketingConversion.deleteMany({ _id: { $in: [...ids] } }, { session })).deletedCount
}

export async function clearExpiredAppointmentMarks(policy: RetentionPolicy, now: Date): Promise<void> {
    await Appointment.updateMany(expiredByDate(policy, "retencaoJornada", APPOINTMENT_MARK_PATH, now), { $set: { [APPOINTMENT_MARK_PATH]: null } }, QUEUE_WRITE)
}

/** Vale o lead gravado em cada fato: o compromisso pode já ter mudado de lead. Os fatos de outros leads continuam na fila. */
async function eraseAppointmentFacts(company: Types.ObjectId, leads: readonly Types.ObjectId[], session?: ClientSession): Promise<void> {
    // A data do marco é do vínculo atual e sai mesmo com a fila vazia.
    await Appointment.updateMany({ companyId: company, leadId: { $in: [...leads] }, "marketing.validoEm": { $type: "date" } }, { $set: { "marketing.validoEm": null } }, { session, ...QUEUE_WRITE })
    const touched = (await Appointment.find({ companyId: company, "marketing.fatos.leadId": { $in: [...leads] } }, "_id", { session }).lean()) as Array<{ _id: Types.ObjectId }>
    if (touched.length === 0) return
    const where = { companyId: company, _id: { $in: touched.map((item) => item._id) } }
    // Soltar a reserva faz quem estiver processando reler a lista.
    await Appointment.updateMany(where, { $pull: { "marketing.fatos": { leadId: { $in: [...leads] } } }, $set: { "marketing.token": null, "marketing.reservadaAte": null } }, { session, ...QUEUE_WRITE })
    await Appointment.updateMany({ ...where, "marketing.fatos": { $size: 0 } }, { $set: { "marketing.estado": "feito" } }, { session, ...QUEUE_WRITE })
}

/** Apaga as conversões do contato e tira da fila os fatos pendentes, para nada voltar depois. */
export async function eraseConversions(companyId: string, contact: Pick<IContact, "_id" | "clientId">, session?: ClientSession): Promise<number> {
    const company = new Types.ObjectId(companyId)
    const leadIds = await leadsOfContact(company, contact, session)
    const docs = (await MarketingConversion.find(contactConversions(company, contact._id, leadIds), "_id leadId", { session }).lean()) as Array<Pick<IMarketingConversion, "_id" | "leadId">>
    const current = [...leadIds, ...docs.map((doc) => doc.leadId)]
    const absorbed = (await Lead.find({ companyId: company, _id: { $in: current } }, "leadsAbsorvidos", { session }).lean()) as Array<Pick<ILead, "leadsAbsorvidos">>
    const leads = [...current, ...absorbed.flatMap((lead) => lead.leadsAbsorvidos ?? [])]
    const $set = { "marketing.estado": "feito", "marketing.token": null, "marketing.reservadaAte": null }
    await LeadEvent.updateMany({ companyId: company, leadId: { $in: leads }, "marketing.estado": "pendente" }, { $set }, { session })
    await eraseAppointmentFacts(company, leads, session)
    return deleteConversions(docs.map((doc) => doc._id), session)
}
