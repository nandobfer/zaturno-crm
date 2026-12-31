import type { ClientSession } from "mongoose"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import type { IMarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionAttempt, type IMarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { ATTEMPT_PATHS, getRetentionPolicy } from "../../services/policy-service"
import { activeConditions, type RetentionPolicy } from "../../utils/expiration"
import { CONVERSION_CURRENCY, PROCESSING } from "../constants"
import { assessForDestination, CONTRACT_VERSION, type ConversionChannel, type ConversionEnvelope, type DeliveryAssessment, type DeliveryExecution, type DeliveryRequest, type DeliverySnapshot, type DestinationConnector, type DestinationSignal } from "../destination-contract"
import { marketingAvailability, type MarketingAvailability } from "./availability"
import { assessEligibility, loadLeadSignals, type LeadSignals } from "./conversion-eligibility"
import { isAnyEventActive } from "./event-activity"

/** Traduz os documentos do banco para o contrato dos destinos (ZC-95). Todo destino passa por aqui. */

export interface DeliveryContext {
    availability: MarketingAvailability
    policy: RetentionPolicy
    now: Date
    session?: ClientSession
}

export interface DeliveryEvaluation {
    avaliacao: DeliveryAssessment
    signals: LeadSignals
    autorizacoes: IMarketingConsent[]
    /** Contato e origem só podem ser usados com a atribuição autorizada. */
    attributed: boolean
    /** Canal confirmado e, no WhatsApp, a interação da conversa; sem isto vale a aquisição, sem canal. */
    comprovacao?: { interacaoId: string | null; canal: ConversionChannel } | null
}

const NO_SIGNALS: LeadSignals = { contactId: null, consents: [], submissoes: new Set(), interacao: null, origemPendente: false }

export async function evaluateForDestination(conversion: IMarketingConversion, lead: ILead | null, { capacidades }: Pick<DestinationConnector, "capacidades">, { availability, policy, now, session }: DeliveryContext): Promise<DeliveryEvaluation> {
    const signals = lead ? await loadLeadSignals(lead, policy, now, session) : NO_SIGNALS
    const { ocorridaEm } = conversion
    const { impedimentos, autorizacoes } = assessEligibility({ availability, eventoAtivo: await isAnyEventActive(conversion, session), contactId: signals.contactId, consents: signals.consents, submissoes: signals.submissoes, submissaoId: conversion.submissaoId ? String(conversion.submissaoId) : null, policy, ocorridaEm, now })
    const attributed = autorizacoes.some((record) => record.finalidade === "atribuicao")
    const sinais: DestinationSignal[] = attributed ? ["contato", ...(signals.interacao ? (["origem_publicitaria"] as const) : [])] : []
    const consentimentos = autorizacoes.map((record) => ({ finalidade: record.finalidade, consentId: String(record._id), manifestadaEm: record.manifestadaEm, validaAte: record.validaAte!, politicaVersao: record.politicaVersao }))
    return { avaliacao: assessForDestination(capacidades, { impedimentos, consentimentos, sinais, ocorridaEm, now }), signals, autorizacoes, attributed }
}

export function envelopeOf(conversion: IMarketingConversion, { destino }: Pick<DestinationConnector, "destino">, { attributed, signals, comprovacao }: DeliveryEvaluation): ConversionEnvelope {
    const { revisao } = conversion
    return {
        versaoContrato: CONTRACT_VERSION,
        identidade: { companyId: String(conversion.companyId), leadId: String(conversion.leadId), ocorrenciaId: String(conversion._id), revisao },
        evento: { acontecimento: conversion.acontecimento, definicoes: conversion.eventos.map((event) => ({ definitionId: String(event.definitionId), versao: event.versao })), referencia: conversion.referencia },
        momento: { ocorridaEm: conversion.ocorridaEm, fuso: "America/Sao_Paulo" },
        valor: conversion.valor === null ? null : { total: conversion.valor, moeda: conversion.moeda ?? CONVERSION_CURRENCY },
        destino,
        origem: {
            interacaoId: attributed ? (comprovacao?.interacaoId ?? (signals.interacao ? String(signals.interacao._id) : null)) : null,
            caminhoRegistro: conversion.caminho,
            canalConversao: comprovacao?.canal ?? null,
        },
        // Só revisão vigente é processada; depois da primeira, ela sempre substitui uma cancelada.
        ajuste: revisao > 1 ? { tipo: "substituicao", revisaoAnterior: revisao - 1 } : { tipo: "nenhum", revisaoAnterior: null },
    }
}

export async function executionOf(delivery: IMarketingConversionDelivery, { policy, now, session }: DeliveryContext): Promise<DeliveryExecution> {
    const { companyId, conversionId, revisao, destino } = delivery
    const deliveries = (await MarketingConversionDelivery.find({ companyId, conversionId, revisao, destino }, "modo", { session }).lean()) as Array<Pick<IMarketingConversionDelivery, "_id" | "modo">>
    const modes = new Map(deliveries.map((item) => [String(item._id), item.modo]))
    const attempts = (await MarketingConversionAttempt.find({ companyId, deliveryId: { $in: deliveries.map((item) => item._id) }, $and: activeConditions(policy, "retencaoEvidencias", ATTEMPT_PATHS, now) }, "deliveryId numero resultado em", { session })
        .sort({ em: 1, _id: 1 })
        .lean()) as Array<Pick<IMarketingConversionAttempt, "deliveryId" | "numero" | "resultado" | "em">>
    return {
        processamentoId: String(delivery._id),
        modo: delivery.modo,
        situacao: delivery.situacao,
        tentativa: (delivery.marketing.tentativas ?? 0) + 1,
        maxTentativas: PROCESSING.maxTentativas,
        historico: attempts.map(({ deliveryId, numero, resultado, em }) => ({ modo: modes.get(String(deliveryId))!, numero, resultado, em })),
    }
}

/** Relê tudo do banco, fora da transação do pedido. `null` = a revisão deixou de valer. */
async function revalidate({ _id, companyId, revisao }: IMarketingConversion, connector: DestinationConnector): Promise<DeliverySnapshot | null> {
    const conversion = (await MarketingConversion.findOne({ _id, companyId, revisao, vigente: true }).lean()) as IMarketingConversion | null
    if (!conversion) return null
    const now = new Date()
    const lead = (await Lead.findOne({ _id: conversion.leadId, companyId }).lean()) as ILead | null
    const [availability, policy] = await Promise.all([marketingAvailability(String(companyId), now), getRetentionPolicy()])
    const evaluation = await evaluateForDestination(conversion, lead, connector, { availability, policy, now })
    return { envelope: envelopeOf(conversion, connector, evaluation), avaliacao: evaluation.avaliacao }
}

export async function buildDeliveryRequest(delivery: IMarketingConversionDelivery, conversion: IMarketingConversion, evaluation: DeliveryEvaluation, connector: DestinationConnector, context: DeliveryContext): Promise<DeliveryRequest> {
    return { envelope: envelopeOf(conversion, connector, evaluation), avaliacao: evaluation.avaliacao, execucao: await executionOf(delivery, context), revalidar: () => revalidate(conversion, connector) }
}
