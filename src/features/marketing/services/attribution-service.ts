import { Types } from "mongoose"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Lead, type ILead, type ILeadOriginEntry } from "@/lib/db/models/Lead"
import { MarketingConsent, type IMarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction, type IMarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import type { IMessage, MessageMarketing } from "@/lib/db/models/Message"
import { encryptSecret } from "@/lib/crypto/secretBox"
import { loggerFor } from "@/lib/logger"
import type { WhatsAppChannel } from "@/features/whatsapp/numbers/channel"
import type { OriginClass } from "../constants"
import { classifyReferral, type InboundReferral } from "../utils/origin"
import { consentCovering } from "../utils/eligibility"
import { isExpired, newExpiry } from "../utils/expiration"
import { closeInteractions } from "./consent-effects"
import { loadConsents } from "./consent-service"
import { publishLeadOrigin } from "./events"
import { refreshLeadOrigin } from "./journey-query"
import { getRetentionPolicy } from "./policy-service"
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
async function setPlainAcquisition(companyId: Types.ObjectId, leadId: Types.ObjectId, classificacao: OriginClass, em: Date): Promise<boolean> {
    const result = await Lead.updateOne({ _id: leadId, companyId, "origemMarketing.aquisicao": null }, { $set: { "origemMarketing.aquisicao": plainEntry(classificacao, em) }, $inc: { origemMarketingRevisao: 1 } })
    return Boolean(result?.modifiedCount)
}

type AssociableMessage = Pick<IMessage, "_id" | "companyId" | "conversationId" | "whatsappNumberId" | "enviadaEm" | "recebidaEm"> & { marketing: MessageMarketing }

/**
 * Liga a origem ao lead resolvido. Devolve a classe gravada (para a telemetria) ou `null` sem lead. A autorização, a
 * política e o prazo são conferidos de novo aqui e, depois de gravar, mais uma vez: uma revogação simultânea vence.
 */
export async function associateOrigin(message: AssociableMessage, now = new Date()): Promise<OriginClass | null> {
    const { marketing } = message
    if (!marketing.leadId) return null
    const companyId = String(message.companyId)
    const lead = (await Lead.findOne({ _id: marketing.leadId, companyId: message.companyId }).lean()) as ILead | null
    // Mesclado entre a leitura da mensagem e agora: a retomada lê o lead que ficou.
    if (!lead) throw new Error("Lead da mensagem não encontrado para associar a origem")
    const acquisition = String(lead.mensagemOrigemId ?? "") === String(message._id)
    const origem = marketing.origem
    if (!origem) return marketing.criado ? "desconhecida" : null

    const plain = async (classificacao: OriginClass) => {
        if (acquisition && (await setPlainAcquisition(message.companyId, lead._id, classificacao, message.enviadaEm))) await publishLeadOrigin(lead)
        return classificacao
    }
    if (!origem.registravel) return plain(origem.classificacao)
    if (!(await isCollectionEnabled(companyId))) return plain("restrita")

    const conversation = (await Conversation.findOne({ _id: message.conversationId, companyId: message.companyId }).select("contactId clientId whatsappNumberId").lean()) as Pick<IConversation, "contactId" | "clientId" | "whatsappNumberId"> | null
    const contactId = conversation?.contactId ?? lead.contactId
    const policy = await getRetentionPolicy()
    const consent = contactId ? consentCovering(await loadConsents(companyId, contactId, "atribuicao"), policy, message.enviadaEm, now) : null
    const expiry = newExpiry(policy, "retencaoJornada", message.enviadaEm)
    if (!consent?.validaAte || isExpired(policy, "retencaoJornada", expiry, now)) return plain("restrita")

    const chave = `message:${String(message._id)}`
    const interaction = (await MarketingInteraction.findOneAndUpdate(
        { companyId: message.companyId, chave },
        {
            $set: { leadId: lead._id, clientId: lead.clientId, contactId, conversationId: message.conversationId },
            $setOnInsert: {
                companyId: message.companyId,
                chave,
                messageId: message._id,
                whatsappNumberId: conversation?.whatsappNumberId ?? message.whatsappNumberId ?? null,
                canal: "whatsapp",
                fonte: "meta",
                classificacao: origem.classificacao,
                natureza: acquisition ? "aquisicao" : "posterior",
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
        { upsert: true, returnDocument: "after" },
    ).lean()) as IMarketingInteraction

    if (marketing.evidencia) {
        const evidence = newExpiry(policy, "retencaoEvidencias", message.enviadaEm)
        if (!isExpired(policy, "retencaoEvidencias", evidence, now)) {
            await MarketingEvidence.updateOne(
                { companyId: message.companyId, interactionId: interaction._id },
                { $set: { contactId }, $setOnInsert: { companyId: message.companyId, interactionId: interaction._id, consentId: consent._id, dados: marketing.evidencia, ocorridaEm: message.enviadaEm, politicaVersao: evidence.versao, venceEm: evidence.venceEm } },
                { upsert: true },
            )
        }
    }

    const still = (await MarketingConsent.findOne({ _id: consent._id, companyId: message.companyId }).lean()) as IMarketingConsent | null
    if (still?.estado !== "autorizada" || still.conflitoEm) {
        await closeInteractions(companyId, [consent._id], now)
        return plain("restrita")
    }
    if (!(await Lead.exists({ _id: lead._id, companyId: message.companyId }))) throw new Error("Lead mesclado durante a associação da origem")
    const changed = await refreshLeadOrigin(companyId, lead._id, { now, policy })
    if (changed) await publishLeadOrigin(changed)
    return origem.classificacao
}
