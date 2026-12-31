import { Types, type ClientSession } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Lead, type ILead, type ILeadOriginEntry } from "@/lib/db/models/Lead"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction, type IMarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { Message, type IMessage, type MessageMarketing } from "@/lib/db/models/Message"
import { encryptSecret } from "@/lib/crypto/secretBox"
import { loggerFor } from "@/lib/logger"
import type { WhatsAppChannel } from "@/features/whatsapp/numbers/channel"
import type { OriginClass } from "../constants"
import { classifyReferral, type InboundReferral } from "../utils/origin"
import { consentCovering } from "../utils/eligibility"
import { isExpired, newExpiry, type RetentionPolicy } from "../utils/expiration"
import { loadConsents } from "./consent-service"
import { publishLeadOrigin } from "./events"
import { refreshLeadOrigin } from "./journey-query"
import { getRetentionPolicy } from "./policy-service"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import { isCollectionEnabled } from "./settings-service"

/**
 * Origem publicitária da mensagem recebida (ZC-93). `prepareInboundMarketing` decide, ANTES de gravar a mensagem, o que
 * esta empresa pode guardar; `associateOrigin` liga o que foi guardado à oportunidade e pode repetir sem duplicar.
 */

const PENDING: MessageMarketing = { estado: "pendente", resolvida: false, leadId: null, criado: false, origem: null, evidencia: null, tentativas: 0 }

export interface InboundMarketingInput {
    companyId: string
    contactId: Types.ObjectId
    canal: WhatsAppChannel
    referral: InboundReferral | null
    occurredAt: Date
    /** O número atende mais de uma empresa: não há como confirmar a anunciante (D5). */
    compartilhado: boolean
    /** Conta que recebeu, informada pelo evento, e a do cadastro do número: diferentes (ou sem a do evento), o anúncio não se confirma. */
    wabaId: string | null
    wabaCadastrada: string | null
    phoneNumberId: string
}

/** Nunca lança: falha aqui descarta a evidência e o atendimento segue. */
export async function prepareInboundMarketing(input: InboundMarketingInput, now = new Date()): Promise<MessageMarketing> {
    const { companyId, referral } = input
    if (input.canal !== "meta") return { ...PENDING }
    try {
        if (!(await isCollectionEnabled(companyId))) return { ...PENDING }
        if (!referral) return { ...PENDING, origem: { classificacao: "desconhecida", titulo: null, registravel: false } }
        const policy = await getRetentionPolicy()
        const consent = consentCovering(await loadConsents(companyId, input.contactId, "atribuicao"), policy, input.occurredAt, now)
        if (!consent) return { ...PENDING, origem: { classificacao: "restrita", titulo: null, registravel: false } }
        const classificacao = classifyReferral(referral, { compartilhado: input.compartilhado, contaConfirmada: Boolean(input.wabaId) && input.wabaId === input.wabaCadastrada })
        const origem = { classificacao, titulo: referral.titulo, registravel: true }
        if (input.compartilhado || (!referral.ctwaClid && !referral.sourceId)) return { ...PENDING, origem }
        const evidencia = encryptSecret(JSON.stringify({ ctwaClid: referral.ctwaClid, sourceId: referral.sourceId, wabaId: input.wabaId, wabaCadastrada: input.wabaCadastrada, phoneNumberId: input.phoneNumberId }))
        return { ...PENDING, origem, evidencia }
    } catch (error) {
        loggerFor({ companyId, module: "marketing" }).warn({ err: error }, "[marketing] Origem da mensagem não avaliada: evidência descartada")
        return { ...PENDING, origem: { classificacao: referral ? "nao_confirmada" : "desconhecida", titulo: null, registravel: false } }
    }
}

const plainEntry = (classificacao: OriginClass, em: Date): ILeadOriginEntry => ({ classificacao, interacaoId: null, em, jornada: null, autorizacao: null })

/** Aquisição sem interação (desconhecida, restrita ou não avaliada). Nunca substitui uma já gravada. */
export async function setPlainAcquisition(companyId: Types.ObjectId, leadId: Types.ObjectId, classificacao: OriginClass, em: Date): Promise<boolean> {
    const result = await Lead.updateOne({ _id: leadId, companyId, "origemMarketing.aquisicao": null }, { $set: { "origemMarketing.aquisicao": plainEntry(classificacao, em) }, $inc: { origemMarketingRevisao: 1 } })
    return Boolean(result?.modifiedCount)
}

type AssociableMessage = Pick<IMessage, "_id" | "companyId" | "conversationId" | "whatsappNumberId" | "enviadaEm" | "recebidaEm"> & { marketing: MessageMarketing }

/**
 * Liga a origem ao lead resolvido. Devolve a classe gravada (para a telemetria) ou `null` sem lead. A gravação roda numa
 * transação que escreve na autorização, o mesmo registro que a revogação e a eliminação encerram: quem conclui depois
 * relê tudo, então dado eliminado nunca volta.
 */
export async function associateOrigin(message: AssociableMessage, now = new Date()): Promise<OriginClass | null> {
    const { marketing } = message
    if (!marketing.leadId) return null
    const companyId = String(message.companyId)
    const lead = (await Lead.findOne({ ...leadOrSurvivor(marketing.leadId), companyId: message.companyId }).lean()) as ILead | null
    if (!lead) throw new Error("Lead da mensagem não encontrado para associar a origem")
    const origem = marketing.origem
    if (!origem) return marketing.criado ? "desconhecida" : null

    const plain = async (classificacao: OriginClass) => {
        if (createdBy(lead, message) && (await setPlainAcquisition(message.companyId, lead._id, classificacao, message.enviadaEm))) await publishLeadOrigin(lead)
        return classificacao
    }
    if (!origem.registravel) return plain(origem.classificacao)
    if (!(await isCollectionEnabled(companyId))) return plain("restrita")

    const policy = await getRetentionPolicy()
    const saved = await inTransaction((session) => recordInteraction(message, policy, now, session))
    if (saved === "eliminada") return plain("desconhecida")
    if (!saved) return plain("restrita")
    if (saved.changed) await publishLeadOrigin(saved.changed)
    return saved.classificacao
}

const createdBy = (lead: Pick<ILead, "mensagemOrigemId">, message: Pick<IMessage, "_id">) => String(lead.mensagemOrigemId ?? "") === String(message._id)

/** Grava interação, evidência e resumo com o que vale DENTRO da transação. `null` = sem autorização; nos dois casos sem origem, nada é gravado. */
async function recordInteraction(message: AssociableMessage, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<{ classificacao: OriginClass; changed: ILead | null } | "eliminada" | null> {
    const { companyId } = message
    const current = (await Message.findOne({ _id: message._id, companyId }, "conversationId marketing", { session }).lean()) as Pick<IMessage, "conversationId" | "marketing"> | null
    const origem = current?.marketing?.origem
    if (!current?.marketing?.leadId || !origem) return "eliminada"
    const lead = (await Lead.findOne({ ...leadOrSurvivor(current.marketing.leadId), companyId }, null, { session }).lean()) as ILead | null
    if (!lead) throw new Error("Lead mesclado durante a associação da origem")
    const conversation = (await Conversation.findOne({ _id: current.conversationId, companyId }, "contactId whatsappNumberId", { session }).lean()) as Pick<IConversation, "contactId" | "whatsappNumberId"> | null
    const contactId = conversation?.contactId ?? lead.contactId
    const consent = contactId ? consentCovering(await loadConsents(String(companyId), contactId, "atribuicao", session), policy, message.enviadaEm, now) : null
    const expiry = newExpiry(policy, "retencaoJornada", message.enviadaEm)
    if (!consent?.validaAte || isExpired(policy, "retencaoJornada", expiry, now)) return null
    // Trava de privacidade do contato: precisa mudar o registro, senão o banco não acusa a disputa com a eliminação.
    const locked = await MarketingConsent.updateOne({ _id: consent._id, companyId, contactId, estado: "autorizada", conflitoEm: null }, { $inc: { usos: 1 } }, { session })
    if (locked.matchedCount === 0) return null

    const chave = `message:${String(message._id)}`
    const interaction = (await MarketingInteraction.findOneAndUpdate(
        { companyId, chave },
        {
            $set: { leadId: lead._id, clientId: lead.clientId, contactId, conversationId: current.conversationId },
            $setOnInsert: {
                companyId,
                chave,
                messageId: message._id,
                whatsappNumberId: conversation?.whatsappNumberId ?? message.whatsappNumberId ?? null,
                canal: "whatsapp",
                fonte: "meta",
                classificacao: origem.classificacao,
                natureza: createdBy(lead, message) ? "aquisicao" : "posterior",
                titulo: origem.titulo,
                campanha: null,
                conjunto: null,
                anuncio: null,
                ocorridaEm: message.enviadaEm,
                recebidaEm: message.recebidaEm ?? message.enviadaEm,
                processadaEm: now,
                politicaVersao: expiry.versao,
                venceEm: expiry.venceEm,
                consentId: consent._id,
                autorizacao: { manifestadaEm: consent.manifestadaEm, validaAte: consent.validaAte, politicaVersao: consent.politicaVersao },
                bloqueadaEm: null,
            },
        },
        { upsert: true, returnDocument: "after", session },
    ).lean()) as IMarketingInteraction

    const { evidencia } = current.marketing
    const evidence = newExpiry(policy, "retencaoEvidencias", message.enviadaEm)
    if (evidencia && !isExpired(policy, "retencaoEvidencias", evidence, now)) {
        await MarketingEvidence.updateOne(
            { companyId, interactionId: interaction._id },
            { $set: { contactId }, $setOnInsert: { companyId, interactionId: interaction._id, consentId: consent._id, dados: evidencia, ocorridaEm: message.enviadaEm, politicaVersao: evidence.versao, venceEm: evidence.venceEm } },
            { upsert: true, session },
        )
    }
    return { classificacao: origem.classificacao, changed: await refreshLeadOrigin(String(companyId), lead._id, { session, now, policy }) }
}
