import type { ClientSession, Types } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery as MetaDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { MarketingMetaConversionLeadsConnection } from "@/lib/db/models/MarketingMetaConversionLeadsConnection"
import type { RetentionPolicy } from "../../utils/expiration"
import type { DeliveryStatus, Impediment } from "../constants"
import type { DestinationOutcome } from "../destination-contract"
import { recordAttempt } from "./conversion-simulator"
import { settleDispatch } from "./meta-dispatch"
import { NOT_IN_COURSE } from "./meta-departure"
import { registerFailure } from "./queue"
import { ATTENTION_CODES, SEND_REASONS, type AttentionCode, type DispatchState, type SendReason } from "../destinations/meta-whatsapp/constants"

const HOUR_MS = 3_600_000
const numberOf = (delivery: MetaDelivery) => (delivery.marketing.tentativas ?? 0) + 1
const reasonOf = (motivo: string): SendReason | null => SEND_REASONS.find((item) => item === motivo) ?? null
const attentionOf = (motivo: string): AttentionCode | null => ATTENTION_CODES.find((item) => item === motivo) ?? null

interface Settlement {
    situacao: DeliveryStatus
    impedimentos: Impediment[]
    motivo: SendReason | null
    dispatch: Exclude<DispatchState, "transmitindo">
    /** O vínculo usado nesta chamada passou a requerer atenção. */
    atencao?: boolean
}

export function settlementOf(outcome: DestinationOutcome<"transmissao">): Settlement {
    if (outcome.tipo === "incerto") return { situacao: "incerto", impedimentos: ["resultado_incerto"], motivo: reasonOf(outcome.motivo), dispatch: "incerta" }
    if (outcome.tipo === "falha")
        return { situacao: outcome.motivo === "substituida" ? "substituido" : "falha", impedimentos: [], motivo: reasonOf(outcome.motivo), dispatch: "livre" }
    if (outcome.tipo === "aguardar") return { situacao: "pendente", impedimentos: [], motivo: null, dispatch: "livre" }
    return { situacao: outcome.situacao, impedimentos: outcome.impedimentos, motivo: null, dispatch: outcome.situacao === "aceito" ? "aceita" : "livre" }
}

/** O envio já aconteceu: o resultado é gravado mesmo se a ocorrência mudou nesse meio-tempo. Dado eliminado não volta. */
export function settle(
    delivery: MetaDelivery,
    token: string,
    dispatchToken: string,
    outcome: DestinationOutcome<"transmissao">,
    policy: RetentionPolicy,
    vinculoRevisao: number,
): Promise<Settlement | null> {
    const now = new Date()
    const { companyId } = delivery
    return inTransaction(async (session) => {
        const result = settlementOf(outcome)
        if (!(await settleDispatch(companyId, dispatchToken, result.dispatch, now, session))) return null
        if (outcome.tipo === "falha" && !outcome.definitiva) {
            const { definitiva } = await registerFailure(MarketingConversionDelivery, delivery, token, now, session)
            const situacao = definitiva ? ("falha" as const) : ("pendente" as const)
            await recordAttempt(delivery, situacao, policy, now, session, result.motivo)
            await MarketingConversionDelivery.updateOne(
                { _id: delivery._id, companyId },
                {
                    $set: { situacao, motivo: result.motivo, ...(definitiva ? { concluidaEm: now } : {}) },
                    ...(outcome.esperarMs ? { $max: { "marketing.proximaEm": new Date(now.getTime() + Math.min(outcome.esperarMs, 24 * HOUR_MS)) } } : {}),
                },
                { session },
            )
            return { ...result, situacao }
        }
        await recordAttempt(delivery, result.situacao, policy, now, session, result.motivo)
        await MarketingConversionDelivery.updateOne(
            { _id: delivery._id, companyId },
            {
                $set: {
                    situacao: result.situacao,
                    impedimentos: result.impedimentos,
                    motivo: result.motivo,
                    concluidaEm: now,
                    "marketing.estado": "feito",
                    "marketing.token": null,
                    "marketing.reservadaAte": null,
                    "marketing.tentativas": numberOf(delivery),
                },
            },
            { session },
        )
        const attention = outcome.tipo === "falha" ? attentionOf(outcome.motivo) : null
        if (!attention) return result
        // A recusa é da credencial desta revisão: um vínculo já reconectado ou alterado não tem nada com ela.
        const marked = delivery.formularioMeta
            ? await MarketingMetaConversionLeadsConnection.updateOne(
                  { _id: delivery.conexaoId, companyId, revisao: vinculoRevisao },
                  {
                      $set: { modo: "pausado", atencao: "A Meta recusou a credencial ou a permissão. Reconecte e verifique novamente.", verificacao: null, teste: null },
                      $inc: { revisao: 1 },
                      $push: { historico: { em: now, por: "sistema", acao: "Credencial recusada", revisao: vinculoRevisao + 1 } },
                  },
                  { session },
              )
            : await MarketingMetaWhatsAppConnection.updateOne(
                  { _id: delivery.conexaoId, companyId, revisao: vinculoRevisao },
                  { $set: { atencao: { codigo: attention, em: now } }, $inc: { revisao: 1 } },
                  { session },
              )
        return { ...result, atencao: marked.matchedCount === 1 }
    })
}

export async function interrupted(
    { companyId, deliveryId, token }: { companyId: Types.ObjectId; deliveryId: Types.ObjectId; token: string },
    policy: RetentionPolicy,
    now: Date,
    session?: ClientSession,
): Promise<{ delivery: MetaDelivery; ocorridaEm: Date } | null> {
    if (!(await settleDispatch(companyId, token, "incerta", now, session, NOT_IN_COURSE))) return null
    const delivery = (await MarketingConversionDelivery.findOne({ _id: deliveryId, companyId }, null, { session }).lean()) as MetaDelivery | null
    if (!delivery) return null
    await recordAttempt(delivery, "incerto", policy, now, session, "interrompido")
    await MarketingConversionDelivery.updateOne(
        { _id: deliveryId, companyId },
        {
            $set: {
                situacao: "incerto",
                impedimentos: ["resultado_incerto"],
                motivo: "interrompido",
                concluidaEm: now,
                "marketing.estado": "feito",
                "marketing.token": null,
                "marketing.reservadaAte": null,
                "marketing.tentativas": numberOf(delivery),
            },
        },
        { session },
    )
    const conversion = (await MarketingConversion.findOne({ _id: delivery.conversionId, companyId }, "ocorridaEm", { session }).lean()) as { ocorridaEm: Date } | null
    return conversion && { delivery, ocorridaEm: conversion.ocorridaEm }
}
