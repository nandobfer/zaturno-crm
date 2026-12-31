import type { ClientSession } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import type { SendReason } from "../../google-ads/constants"
import { newExpiry, type RetentionPolicy } from "../../utils/expiration"
import { LOCAL_CONNECTOR, type DestinationOutcome } from "../destination-contract"
import type { MarketingAvailability } from "./availability"
import { toAuthorization } from "./conversion-eligibility"
import { buildDeliveryRequest, evaluateForDestination } from "./delivery-request"
import { finish, LostReservation, readHeld } from "./queue"

/**
 * Avaliador local: avalia localmente e NÃO chama nenhuma plataforma. A avaliação e a gravação ficam na mesma
 * transação, que escreve nas autorizações usadas: uma revogação ou eliminação simultânea obriga a reler tudo.
 */

export interface SimulationResult {
    outcome: DestinationOutcome<"simulacao">
    lead: ILead | null
    ocorridaEm: Date | null
}

interface SimulationContext {
    availability: MarketingAvailability
    policy: RetentionPolicy
    now: Date
}

export function simulateDelivery(claimed: IMarketingConversionDelivery, token: string, { availability, policy, now }: SimulationContext): Promise<SimulationResult> {
    return inTransaction(async (session): Promise<SimulationResult> => {
        const delivery = await readHeld(MarketingConversionDelivery, claimed, token, session)
        const { companyId } = delivery
        const conversion = (await MarketingConversion.findOne({ _id: delivery.conversionId, companyId }, null, { session }).lean()) as IMarketingConversion | null
        if (!conversion?.vigente || conversion.revisao !== delivery.revisao) {
            await finish(MarketingConversionDelivery, delivery, token, { $set: { situacao: "substituido", concluidaEm: now } }, session)
            return { outcome: { tipo: "falha", definitiva: true, motivo: "substituida" }, lead: null, ocorridaEm: null }
        }
        const lead = (await Lead.findOne({ _id: conversion.leadId, companyId }, null, { session }).lean()) as ILead | null
        const context = { availability, policy, now, session }
        const evaluation = await evaluateForDestination(conversion, lead, LOCAL_CONNECTOR, context)
        const { signals, autorizacoes, attributed } = evaluation
        if (signals.origemPendente) return { outcome: { tipo: "aguardar", motivo: "origem_em_associacao" }, lead: null, ocorridaEm: null }

        const outcome = await LOCAL_CONNECTOR.processar(await buildDeliveryRequest(delivery, conversion, evaluation, LOCAL_CONNECTOR, context))
        const { situacao, impedimentos } = outcome
        for (const consent of autorizacoes) {
            const locked = await MarketingConsent.updateOne({ _id: consent._id, companyId, estado: "autorizada", conflitoEm: null }, { $inc: { usos: 1 } }, { session })
            if (locked.matchedCount === 0) throw new Error("Autorização encerrada durante a avaliação")
        }
        const saved = await MarketingConversion.updateOne(
            { _id: conversion._id, companyId, revisao: conversion.revisao, vigente: true },
            { $set: { situacao, impedimentos, autorizacoes: autorizacoes.map(toAuthorization), contactId: attributed ? signals.contactId : null, interacaoId: attributed ? (signals.interacao?._id ?? null) : null } },
            { session },
        )
        if (saved.matchedCount === 0) throw new LostReservation()
        await recordAttempt(delivery, situacao, policy, now, session)
        await finish(MarketingConversionDelivery, delivery, token, { $set: { situacao, impedimentos, concluidaEm: now } }, session)
        return { outcome, lead, ocorridaEm: conversion.ocorridaEm }
    })
}

/** Uma linha por execução; falha guarda só o resultado, nunca o erro. */
export async function recordAttempt(delivery: IMarketingConversionDelivery, resultado: IMarketingConversionDelivery["situacao"], policy: RetentionPolicy, now: Date, session?: ClientSession, motivo?: SendReason | null): Promise<void> {
    const expiry = newExpiry(policy, "retencaoEvidencias", now)
    await MarketingConversionAttempt.create(
        [{ companyId: delivery.companyId, conversionId: delivery.conversionId, deliveryId: delivery._id, revisao: delivery.revisao, numero: (delivery.marketing.tentativas ?? 0) + 1, resultado, ...(motivo ? { motivo } : {}), em: now, politicaVersao: expiry.versao, venceEm: expiry.venceEm }],
        { session },
    )
}
