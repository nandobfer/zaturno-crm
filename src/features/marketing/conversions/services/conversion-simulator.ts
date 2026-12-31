import type { ClientSession } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingEventVersion, type IMarketingEventVersion } from "@/lib/db/models/MarketingEventVersion"
import { newExpiry, type RetentionPolicy } from "../../utils/expiration"
import type { Impediment } from "../constants"
import type { DestinationOutcome } from "../destination-contract"
import type { MarketingAvailability } from "./availability"
import { assessEligibility, loadLeadSignals, toAuthorization } from "./conversion-eligibility"
import { finish, LostReservation, readHeld } from "./queue"

/**
 * Único destino desta entrega: avalia localmente e NÃO chama nenhuma plataforma. A avaliação e a gravação ficam na mesma
 * transação, que escreve nas autorizações usadas: uma revogação ou eliminação simultânea obriga a reler tudo.
 */

export interface SimulationResult {
    outcome: DestinationOutcome
    lead: ILead | null
    ocorridaEm: Date | null
}

interface SimulationContext {
    availability: MarketingAvailability
    policy: RetentionPolicy
    now: Date
}

/** Algum evento seguiu ativo desde o fato? Desativar bloqueia o que estava pendente, mesmo que o evento volte depois. */
export async function isAnyEventActive({ companyId, eventos }: Pick<IMarketingConversion, "companyId" | "eventos">, session?: ClientSession): Promise<boolean> {
    const stops = (await MarketingEventVersion.find({ companyId, definitionId: { $in: eventos.map((event) => event.definitionId) }, ativo: false }, "definitionId versao", { session }).lean()) as Array<Pick<IMarketingEventVersion, "definitionId" | "versao">>
    return eventos.some((event) => !stops.some((stop) => String(stop.definitionId) === String(event.definitionId) && stop.versao > event.versao))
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
        const signals = lead ? await loadLeadSignals(lead, policy, now, session) : { contactId: null, consents: [], interacao: null, origemPendente: false }
        if (signals.origemPendente) return { outcome: { tipo: "aguardar", motivo: "origem_em_associacao" }, lead: null, ocorridaEm: null }

        const { impedimentos, autorizacoes } = assessEligibility({ availability, eventoAtivo: await isAnyEventActive(conversion, session), contactId: signals.contactId, consents: signals.consents, policy, ocorridaEm: conversion.ocorridaEm, now })
        for (const consent of autorizacoes) {
            const locked = await MarketingConsent.updateOne({ _id: consent._id, companyId, estado: "autorizada", conflitoEm: null }, { $inc: { usos: 1 } }, { session })
            if (locked.matchedCount === 0) throw new Error("Autorização encerrada durante a avaliação")
        }
        const attributed = autorizacoes.some((record) => record.finalidade === "atribuicao")
        const situacao = impedimentos.length > 0 ? ("bloqueado" as const) : ("simulado" as const)
        const saved = await MarketingConversion.updateOne(
            { _id: conversion._id, companyId, revisao: conversion.revisao, vigente: true },
            { $set: { situacao, impedimentos, autorizacoes: autorizacoes.map(toAuthorization), contactId: attributed ? signals.contactId : null, interacaoId: attributed ? (signals.interacao?._id ?? null) : null } },
            { session },
        )
        if (saved.matchedCount === 0) throw new LostReservation()
        await recordAttempt(delivery, situacao, policy, now, session)
        await finish(MarketingConversionDelivery, delivery, token, { $set: { situacao, impedimentos: impedimentos as Impediment[], concluidaEm: now } }, session)
        return { outcome: { tipo: "concluido", situacao, impedimentos }, lead, ocorridaEm: conversion.ocorridaEm }
    })
}

/** Uma linha por execução; falha guarda só o resultado, nunca o erro. */
export async function recordAttempt(delivery: IMarketingConversionDelivery, resultado: IMarketingConversionDelivery["situacao"], policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<void> {
    const expiry = newExpiry(policy, "retencaoEvidencias", now)
    await MarketingConversionAttempt.create(
        [{ companyId: delivery.companyId, conversionId: delivery.conversionId, deliveryId: delivery._id, revisao: delivery.revisao, numero: (delivery.marketing.tentativas ?? 0) + 1, resultado, em: now, politicaVersao: expiry.versao, venceEm: expiry.venceEm }],
        { session },
    )
}
