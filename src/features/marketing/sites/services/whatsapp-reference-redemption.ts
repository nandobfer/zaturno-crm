import type { ClientSession, Types } from "mongoose"
import { observeReferenceAttempt, observeReferenceLinked, observeReferenceRejection, type ReferenceRejection } from "@/lib/analytics/metrics"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { inTransaction } from "@/lib/db/transaction"
import { Client } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingSite, type IMarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingWhatsAppButton, type IMarketingWhatsAppButton } from "@/lib/db/models/MarketingWhatsAppButton"
import { MarketingWhatsAppReference, type IMarketingWhatsAppReference } from "@/lib/db/models/MarketingWhatsAppReference"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import { samePhone } from "@/features/whatsapp/evolution/phone"
import type { OriginClass } from "../../constants"
import { publishLeadOrigin, publishMarketingUpdated } from "../../services/events"
import { refreshLeadOrigin } from "../../services/journey-query"
import { getRetentionPolicy } from "../../services/policy-service"
import { isCollectionEnabled, loadMarketingSettings } from "../../services/settings-service"
import type { RetentionPolicy } from "../../utils/expiration"
import { isKnownOrigin } from "../../utils/origin"
import { REFERENCE_LIMITS } from "../constants"
import { consumeSiteRate } from "./rate-limit"
import { fingerprint } from "./signing"
import type { WebAttribution } from "./web-consent"
import { authorizeOrigin, permittedVisits, recordVisit } from "./web-visit-service"
import { referenceHash } from "./whatsapp-reference-service"

/**
 * Resgate da referência na oportunidade já resolvida pela mensagem (ZC-97). Tudo é relido e gravado numa transação: ou a
 * referência é consumida com a visita na jornada, ou nada muda. O lead nunca é criado aqui.
 */

/** O que fica na mensagem até a associação: a impressão e, no WhatsApp Web, o telefone que recebeu. Nunca lança: sem ela, o atendimento segue sem a origem. */
export async function referenceCandidate(input: { companyId: string; numberId: string; telefone: string | null; from: string; codigos: readonly string[] | undefined }): Promise<{ hash: string | null; telefone: string | null } | null> {
    const { companyId, numberId, telefone, from, codigos } = input
    if (!codigos?.length) return null
    try {
        // Quem tenta códigos em série para de ser avaliado; a conversa continua normal.
        if (!(await consumeSiteRate(companyId, `candidato:${numberId}:${fingerprint("telefone", companyId, from)}`, REFERENCE_LIMITS.candidatosPorMinuto))) return null
        return { hash: codigos.length === 1 ? referenceHash(companyId, codigos[0]!) : null, telefone }
    } catch {
        return null
    }
}

/** Recusa definitiva: desfaz a transação sem deixar a referência consumida. */
class Refused extends Error {
    constructor(readonly motivo: ReferenceRejection) {
        super(motivo)
    }
}

type LinkableMessage = Pick<IMessage, "_id" | "companyId" | "enviadaEm" | "recebidaEm">

/** `nativa` = classe já associada pelos metadados da Meta: conhecida, ela continua sendo a aquisição. */
export async function redeemReference(message: LinkableMessage, nativa: OriginClass | null, now = new Date()): Promise<boolean> {
    const start = performance.now()
    const seconds = () => (performance.now() - start) / 1000
    const companyId = String(message.companyId)
    try {
        if (!(await isCollectionEnabled(companyId))) throw new Refused("inelegivel")
        const policy = await getRetentionPolicy()
        const sharing = (await loadMarketingSettings(companyId)).finalidades.includes("compartilhamento")
        const result = await inTransaction((session) => link({ message, nativa, sharing, policy, now }, session))
        if (result.repetida) {
            observeReferenceAttempt("repetida", seconds())
            return true
        }
        observeReferenceAttempt("vinculada", seconds())
        observeReferenceLinked(result.emitidaEm, message.recebidaEm ?? message.enviadaEm)
        await publishLeadOrigin(result.lead)
        await publishMarketingUpdated(companyId)
        return true
    } catch (error) {
        if (!(error instanceof Refused)) {
            observeReferenceAttempt("falha", seconds())
            throw error
        }
        observeReferenceAttempt("sem_vinculo", seconds())
        // Conta uma vez: só quem tira o candidato da mensagem.
        const closed = await Message.updateOne({ _id: message._id, companyId: message.companyId, "marketing.referencia": { $ne: null } }, { $set: { "marketing.referencia": null } })
        if (closed?.modifiedCount) observeReferenceRejection(error.motivo)
        return false
    }
}

interface LinkInput {
    message: LinkableMessage
    nativa: OriginClass | null
    sharing: boolean
    policy: RetentionPolicy
    now: Date
}
type LinkResult = { repetida: true } | { repetida: false; lead: ILead; emitidaEm: Date }

async function link({ message, nativa, sharing, policy, now }: LinkInput, session?: ClientSession): Promise<LinkResult> {
    const { companyId } = message
    const current = (await Message.findOne({ _id: message._id, companyId }, "conversationId marketing roteamento", { session }).lean()) as Pick<IMessage, "conversationId" | "marketing" | "roteamento"> | null
    const candidate = current?.marketing?.referencia
    if (!current?.marketing?.leadId || !candidate) throw new Refused("inelegivel")
    if (!candidate.hash) throw new Refused("ambigua")
    const lead = (await Lead.findOne({ ...leadOrSurvivor(current.marketing.leadId), companyId }, null, { session }).lean()) as ILead | null
    if (!lead) throw new Error("Lead mesclado durante a associação da referência")
    const conversation = (await Conversation.findOne({ _id: current.conversationId, companyId }, "contactId whatsappNumberId", { session }).lean()) as Pick<IConversation, "contactId" | "whatsappNumberId"> | null
    if (!conversation?.contactId || !conversation.whatsappNumberId) throw new Refused("inelegivel")

    const reference = (await MarketingWhatsAppReference.findOne({ companyId, codigoHash: candidate.hash }, null, { session }).lean()) as IMarketingWhatsAppReference | null
    if (!reference) throw new Refused("invalida")
    if (reference.estado === "usada") {
        if (String(reference.messageId) === String(message._id)) return { repetida: true }
        throw new Refused("utilizada")
    }
    if (reference.estado === "revogada") throw new Refused("bloqueada")
    // Vale a chegada no CRM: a retomada depois do prazo termina o que chegou a tempo.
    if (reference.estado === "expirada" || !reference.dados || (message.recebidaEm ?? message.enviadaEm) > reference.expiraEm) throw new Refused("vencida")
    const received = current.roteamento?.phoneNumberId
    const site = await assertDestination(reference, { whatsappNumberId: conversation.whatsappNumberId, ref: typeof received === "string" ? received : null, telefone: candidate.telefone ?? null }, session)

    const { contactId } = conversation
    if (await isOptedOut(companyId, contactId, lead.clientId, session)) throw new Refused("bloqueada")
    const reserved = await MarketingWhatsAppReference.findOneAndUpdate(
        { _id: reference._id, companyId, estado: "pendente", expiraEm: reference.expiraEm },
        { $set: { estado: "usada", messageId: message._id, contactId, usadaEm: now, dados: null } },
        { session },
    ).lean()
    if (!reserved) throw new Refused("utilizada")

    const origin = JSON.parse(decryptSecret(reference.dados)) as WebAttribution
    const scope = { referenciaId: reference._id }
    const consent = await authorizeOrigin({ companyId, contactId, scope, origin, manifestacoes: reference.manifestacoes, fonte: "site", evidenciaRef: `Aviso do site ${site.nome}: ${origin.referencia}` }, policy, now, session)
    if (!consent?.validaAte) throw new Refused("bloqueada")

    const created = String(lead.mensagemOrigemId ?? "") === String(message._id)
    const context = {
        companyId,
        contactId,
        lead,
        consent,
        site: { id: reference.siteId, nome: site.nome },
        scope,
        natureza: created && !(nativa && isKnownOrigin(nativa)) ? ("aquisicao" as const) : ("posterior" as const),
        recebidaEm: message.recebidaEm ?? message.enviadaEm,
        conversa: { messageId: message._id, conversationId: current.conversationId, whatsappNumberId: conversation.whatsappNumberId, referenciaId: reference._id },
    }
    let recorded = 0
    for (const visit of await permittedVisits({ companyId, scope, sharing, visitas: origin.visitas }, session)) if (await recordVisit(context, visit, policy, now, session)) recorded++
    if (recorded === 0) throw new Refused("inelegivel")
    await MarketingWhatsAppButton.updateOne({ _id: reference.buttonId, companyId }, { $inc: { vinculadas: 1 }, $set: { ultimoVinculoEm: now } }, { session })
    const changed = await refreshLeadOrigin(String(companyId), lead._id, { session, now, policy })
    return { repetida: false, lead: changed ?? lead, emitidaEm: reference.emitidaEm }
}

/** Descadastro do contato ou do cliente. A oportunidade aberta é reaproveitada mesmo com ele, então ter lead não basta. */
async function isOptedOut(companyId: Types.ObjectId, contactId: Types.ObjectId, leadClientId: Types.ObjectId | null | undefined, session?: ClientSession): Promise<boolean> {
    const contact = (await Contact.findOne({ _id: contactId, companyId }, "clientId optOutEm", { session }).lean()) as Pick<IContact, "clientId" | "optOutEm"> | null
    if (!contact || contact.optOutEm) return true
    const clientIds = [contact.clientId, leadClientId].filter((id) => id != null)
    return clientIds.length > 0 && Boolean(await Client.findOne({ _id: { $in: clientIds }, companyId, optOut: { $ne: null } }, "_id", { session }).lean())
}

/** A mensagem precisa ter chegado pelo número da emissão, que ainda precisa ser o do botão. Divergência não consome a referência. */
async function assertDestination(reference: IMarketingWhatsAppReference, received: { whatsappNumberId: Types.ObjectId; ref: string | null; telefone: string | null }, session?: ClientSession): Promise<Pick<IMarketingSite, "nome">> {
    const { companyId } = reference
    const number = String(reference.whatsappNumberId)
    if (String(received.whatsappNumberId) !== number || received.ref !== reference.destinoRef) throw new Refused("destino_divergente")
    // O id da instância não muda quando ela é conectada a outro telefone; na Meta, a referência do canal já é o telefone.
    if (reference.canal === "web" && !samePhone(received.telefone, reference.destinoTelefone)) throw new Refused("destino_divergente")
    const site = (await MarketingSite.findOne({ _id: reference.siteId, companyId }, "nome ativo", { session }).lean()) as Pick<IMarketingSite, "nome" | "ativo"> | null
    const button = (await MarketingWhatsAppButton.findOne({ _id: reference.buttonId, companyId }, "ativo whatsappNumberId", { session }).lean()) as Pick<IMarketingWhatsAppButton, "ativo" | "whatsappNumberId"> | null
    if (!site?.ativo || !button?.ativo) throw new Refused("inelegivel")
    if (String(button.whatsappNumberId) !== number) throw new Refused("destino_divergente")
    return site
}
