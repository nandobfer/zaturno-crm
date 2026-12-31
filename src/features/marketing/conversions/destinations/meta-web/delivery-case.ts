import type { ClientSession, Types } from "mongoose"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { Contact } from "@/lib/db/models/Contact"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import type { IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingConversionEvidence, type IMarketingConversionEvidence } from "@/lib/db/models/MarketingConversionEvidence"
import { MarketingMetaWebConnection, type IMarketingMetaWebConnection } from "@/lib/db/models/MarketingMetaWebConnection"
import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { MarketingWebConversionEvidence, type IMarketingWebConversionEvidence } from "@/lib/db/models/MarketingWebConversionEvidence"
import { CONSENT_PURPOSES } from "../../../constants"
import { CONVERSION_PATHS } from "../../../services/policy-service"
import { activeConditions } from "../../../utils/expiration"
import type { ConversionChannel, DestinationCapabilities, DestinationRef } from "../../destination-contract"
import { envelopeOf, evaluateForDestination, type DeliveryContext } from "../../services/delivery-request"
import type { MetaCaseBase } from "../meta/delivery-engine"
import { META_WEB_CHANNEL, META_WINDOW_DAYS } from "./constants"
import { assessWebCase, pixelKeyState, type WebCase } from "./eligibility"
import { mappedWebEvent, routeFact, servesSite } from "./mapping"
import type { MatchData } from "./payload"
import { matchData, type StoredSignals } from "./signals"

/** Junta tudo o que decide um envio da Meta Ads (ZC-99): ocorrência, envio do formulário, canal, sinais e vínculo. */

/** Canal e sinais são conferidos aqui, com o motivo de cada falta: nenhum sinal genérico é exigido. */
export const META_WEB_CAPABILITIES: DestinationCapabilities = { prazoDias: META_WINDOW_DAYS, sinaisMinimos: [], ajustes: ["nenhum"] }

export const metaWebDestination = (connection: Pick<IMarketingMetaWebConnection, "_id" | "datasetId">, eventoMeta: string): DestinationRef => ({
    canal: META_WEB_CHANNEL,
    conexaoId: String(connection._id),
    contaId: connection.datasetId,
    acaoId: eventoMeta,
})

export interface WebDeliveryCase extends MetaCaseBase {
    connection: IMarketingMetaWebConnection | null
    /** Chave comum com o Pixel ou id da ocorrência. */
    eventId: string
    pagina: string | null
    correspondencia: MatchData | null
}

export type WebCaseTarget = Pick<IMarketingConversionDelivery, "companyId" | "conversionId" | "revisao" | "conexaoId" | "eventoMeta"> & { modo: "simulacao" | "transmissao" }
type Submission = Pick<IMarketingSubmission, "_id" | "identificador" | "siteId" | "leadId" | "contactId">

export async function findSubmission(companyId: Types.ObjectId, id: Types.ObjectId | null | undefined, session?: ClientSession): Promise<Submission | null> {
    if (!id) return null
    return (await MarketingSubmission.findOne({ _id: id, companyId }, "identificador siteId leadId contactId", { session }).lean()) as Submission | null
}

/** Sem a chave de criptografia, os sinais não existem para o envio. */
function openSignals(evidence: IMarketingWebConversionEvidence | null): StoredSignals | null {
    try {
        return evidence && (JSON.parse(decryptSecret(evidence.dados)) as StoredSignals)
    } catch {
        return null
    }
}

/** `null` = a revisão deixou de valer. */
export async function loadWebCase(target: WebCaseTarget, context: DeliveryContext): Promise<WebDeliveryCase | null> {
    const { companyId } = target
    const { policy, now, session } = context
    const conversion = (await MarketingConversion.findOne({ _id: target.conversionId, companyId, revisao: target.revisao, vigente: true }, null, { session }).lean()) as IMarketingConversion | null
    if (!conversion) return null
    const eventoMeta = target.eventoMeta!
    const formulario = conversion.acontecimento === "submissao_site"
    const lead = (await Lead.findOne({ _id: conversion.leadId, companyId }, null, { session }).lean()) as ILead | null
    const connections = (await MarketingMetaWebConnection.find({ companyId }, null, { session }).lean()) as IMarketingMetaWebConnection[]
    const connection = connections.find((item) => String(item._id) === String(target.conexaoId)) ?? null
    // Só os eventos ligados a este vínculo quando o fato aconteceu: desativar um deles bloqueia o envio.
    const mapped = conversion.eventos.filter((event) => connection && mappedWebEvent(connection, { ...conversion, eventos: [event] }) === eventoMeta)
    const evaluation = await evaluateForDestination({ ...conversion, eventos: mapped }, lead, { capacidades: META_WEB_CAPABILITIES }, context)
    const { contactId } = evaluation.signals
    const autorizado = Boolean(contactId) && CONSENT_PURPOSES.every((finalidade) => evaluation.autorizacoes.some((record) => record.finalidade === finalidade))

    const submission = await findSubmission(companyId, formulario ? conversion.submissaoId : lead?.submissaoOrigemId, session)
    const active = { $and: activeConditions(policy, "retencaoEvidencias", CONVERSION_PATHS, now) }
    const signals =
        formulario && submission && autorizado
            ? openSignals((await MarketingWebConversionEvidence.findOne({ companyId, submissaoId: submission._id, contactId, ...active }, null, { session }).lean()) as IMarketingWebConversionEvidence | null)
            : null
    const declared = formulario
        ? null
        : ((await MarketingConversionEvidence.findOne({ companyId, conversionId: conversion._id, revisao: conversion.revisao, ...active }, "canal", { session }).lean()) as Pick<IMarketingConversionEvidence, "canal"> | null)
    const canal: ConversionChannel | null = formulario ? (submission ? "site" : null) : (declared?.canal ?? null)
    const contact = autorizado ? ((await Contact.findOne({ _id: contactId, companyId }, "celular", { session }).lean()) as { celular?: string | null } | null) : null
    const correspondencia = autorizado ? matchData(contact, signals) : null

    const leads = lead ? [lead._id, ...(lead.leadsAbsorvidos ?? [])].map(String) : []
    const routes = routeFact(connections, conversion, { formulario, siteId: submission?.siteId ?? null })
    const facts: WebCase = {
        modo: target.modo,
        acontecimento: conversion.acontecimento,
        eventoMeta,
        ocorridaEm: conversion.ocorridaEm,
        now,
        valor: conversion.valor === null ? null : { total: conversion.valor, moeda: conversion.moeda ?? "" },
        vinculo: connection && { modo: connection.modo, atencao: Boolean(connection.atencao), datasetId: connection.datasetId, pixel: connection.pixel },
        ambiguo: target.modo === "transmissao" && routes.filter((route) => route.modo === "transmissao").length > 1,
        rota: routes.some((route) => String(route.connection._id) === String(target.conexaoId) && route.modo === target.modo && route.eventoMeta === eventoMeta),
        canal,
        envio:
            formulario && submission
                ? {
                      corresponde: leads.includes(String(submission.leadId)) && (!contactId || String(submission.contactId) === String(contactId)),
                      atendido: Boolean(connection && servesSite(connection, submission.siteId)),
                      pagina: signals?.pagina ?? null,
                      navegador: signals?.navegador ?? null,
                      pixel: signals?.pixel ?? null,
                  }
                : null,
        leadDeFormulario: Boolean(lead?.submissaoOrigemId),
        correspondencia,
    }
    const impedimentos = [...new Set([...evaluation.avaliacao.impedimentos, ...assessWebCase(facts)])]
    const avaliacao = { ...evaluation.avaliacao, impedimentos, elegivel: impedimentos.length === 0 && !evaluation.avaliacao.prazo.expirado }
    const destino = connection ? metaWebDestination(connection, eventoMeta) : { canal: META_WEB_CHANNEL, conexaoId: String(target.conexaoId), contaId: null, acaoId: eventoMeta }
    return {
        conversion,
        lead,
        connection,
        eventId: formulario && submission ? submission.identificador : `crm-${String(conversion._id)}`,
        pagina: signals?.pagina ?? null,
        correspondencia,
        chavePixel: pixelKeyState(facts),
        evaluation,
        snapshot: { envelope: envelopeOf(conversion, { destino }, { ...evaluation, comprovacao: canal && { interacaoId: null, canal } }), avaliacao },
    }
}
