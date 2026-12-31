import type { ClientSession, Types } from "mongoose"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import type { IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingConversionEvidence, type IMarketingConversionEvidence } from "@/lib/db/models/MarketingConversionEvidence"
import { MarketingMetaWhatsAppConnection, type IMarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { Message } from "@/lib/db/models/Message"
import { findSendingNumber } from "@/features/whatsapp/numbers/directory"
import { CONVERSION_PATHS } from "../../../services/policy-service"
import { activeConditions } from "../../../utils/expiration"
import type { DeliverySnapshot, DestinationCapabilities, DestinationRef } from "../../destination-contract"
import { envelopeOf, evaluateForDestination, type DeliveryContext, type DeliveryEvaluation } from "../../services/delivery-request"
import { provingMessage } from "../../utils/proving-message"
import { META_WHATSAPP_CHANNEL, META_WINDOW_DAYS, type MetaEvent } from "./constants"
import { assessMetaCase } from "./eligibility"
import { mappedEvent } from "./mapping"
import { resolveInteraction, type ResolvedClick } from "./interaction-resolver"

/** Junta tudo o que decide um envio (ZC-100): ocorrência, comprovação, interação, vínculo e número, lidos juntos. */

/** Origem e canal são conferidos pela comprovação, então nenhum sinal genérico é exigido. */
export const META_CAPABILITIES: DestinationCapabilities = { prazoDias: META_WINDOW_DAYS, sinaisMinimos: [], ajustes: ["nenhum"] }

export const metaDestination = (connection: Pick<IMarketingMetaWhatsAppConnection, "_id" | "datasetId">, eventoMeta: MetaEvent): DestinationRef => ({
    canal: META_WHATSAPP_CHANNEL,
    conexaoId: String(connection._id),
    contaId: connection.datasetId,
    acaoId: eventoMeta,
})

export interface DeliveryCase {
    conversion: IMarketingConversion
    lead: ILead | null
    connection: IMarketingMetaWhatsAppConnection | null
    evidence: IMarketingConversionEvidence | null
    resolved: ResolvedClick | null
    evaluation: DeliveryEvaluation
    snapshot: DeliverySnapshot
}

export type CaseTarget = Pick<IMarketingConversionDelivery, "companyId" | "conversionId" | "revisao" | "conexaoId"> & { eventoMeta: MetaEvent | null; modo: "simulacao" | "transmissao" }

async function loadEvidence(target: CaseTarget, { policy, now, session }: DeliveryContext) {
    return (await MarketingConversionEvidence.findOne(
        { companyId: target.companyId, conversionId: target.conversionId, revisao: target.revisao, $and: activeConditions(policy, "retencaoEvidencias", CONVERSION_PATHS, now) },
        null,
        { session },
    ).lean()) as IMarketingConversionEvidence | null
}

async function conversationOf(companyId: Types.ObjectId, id: Types.ObjectId | null, session?: ClientSession) {
    if (!id) return null
    return (await Conversation.findOne({ _id: id, companyId }, "contactId whatsappNumberId", { session }).lean()) as Pick<IConversation, "contactId" | "whatsappNumberId"> | null
}

/** `null` = a revisão deixou de valer. */
export async function loadDeliveryCase(target: CaseTarget, context: DeliveryContext): Promise<DeliveryCase | null> {
    const { companyId } = target
    const { policy, now, session } = context
    const conversion = (await MarketingConversion.findOne({ _id: target.conversionId, companyId, revisao: target.revisao, vigente: true }, null, { session }).lean()) as IMarketingConversion | null
    if (!conversion) return null
    const eventoMeta = target.eventoMeta!
    const lead = (await Lead.findOne({ _id: conversion.leadId, companyId }, null, { session }).lean()) as ILead | null
    const connection = (await MarketingMetaWhatsAppConnection.findOne({ _id: target.conexaoId, companyId }, null, { session }).lean()) as IMarketingMetaWhatsAppConnection | null
    const evidence = await loadEvidence(target, context)
    // Só os eventos ligados a este vínculo quando o fato aconteceu: desativar um deles bloqueia o envio.
    const mapped = conversion.eventos.filter((event) => connection && mappedEvent(connection, { ...conversion, eventos: [event] }) === eventoMeta)
    const evaluation = await evaluateForDestination({ ...conversion, eventos: mapped }, lead, { capacidades: META_CAPABILITIES }, context)
    const conversation = await conversationOf(companyId, evidence?.conversationId ?? null, session)
    const numberId = conversation?.whatsappNumberId ?? null
    const resolved = evidence && lead && conversation ? await resolveInteraction(evidence, lead, evaluation.signals.contactId, numberId, policy, now, session) : null
    const messageId = evidence?.messageId
    const interacao = resolved?.interacao
    const mensagemValida = Boolean(messageId && interacao && evidence?.conversationId && (await Message.exists({ _id: messageId, ...provingMessage(companyId, evidence.conversationId, interacao.ocorridaEm, conversion.ocorridaEm) }).session(session ?? null)))
    const [linked, proven] = await Promise.all([
        connection ? findSendingNumber(String(companyId), String(connection.whatsappNumberId)) : null,
        numberId ? findSendingNumber(String(companyId), String(numberId), { includeRemoved: true }) : null,
    ])
    const doc = linked?.canal === "meta" ? linked.number : null
    const own = assessMetaCase({
        modo: target.modo,
        eventoMeta,
        ocorridaEm: conversion.ocorridaEm,
        valor: conversion.valor === null ? null : { total: conversion.valor, moeda: conversion.moeda ?? "" },
        vinculo: connection ? { modo: connection.modo, atencao: Boolean(connection.atencao), whatsappNumberId: String(connection.whatsappNumberId), wabaId: connection.wabaId } : null,
        numero: doc ? { ativo: linked!.ativo, wabaId: doc.wabaId, phoneNumberId: doc.phoneNumberId } : null,
        comprovacao: evidence ? { canal: evidence.canal, numeroId: numberId ? String(numberId) : null, canalNumero: proven?.canal ?? null, mensagemValida } : null,
        interacao: resolved?.interacao ?? null,
        clique: resolved?.clique ?? { estado: "indisponivel" },
    })
    const impedimentos = [...new Set([...evaluation.avaliacao.impedimentos, ...own])]
    const avaliacao = { ...evaluation.avaliacao, impedimentos, elegivel: impedimentos.length === 0 && !evaluation.avaliacao.prazo.expirado }
    const comprovacao = evidence?.canal === "whatsapp" && resolved?.interactionId ? { interacaoId: resolved.interactionId, canal: "whatsapp" as const } : null
    const destino = connection ? metaDestination(connection, eventoMeta) : { canal: META_WHATSAPP_CHANNEL, conexaoId: String(target.conexaoId), contaId: null, acaoId: eventoMeta }
    return { conversion, lead, connection, evidence, resolved, evaluation, snapshot: { envelope: envelopeOf(conversion, { destino }, { ...evaluation, comprovacao }), avaliacao } }
}
