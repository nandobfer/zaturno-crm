import { Types } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import type { ILead } from "@/lib/db/models/Lead"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { publishLeadOrigin } from "../../services/events"
import { getRetentionPolicy } from "../../services/policy-service"
import type { ConversionDetailDto } from "../types"
import { findConnection } from "../destinations/meta-whatsapp/connection-service"
import { REPROCESSABLE } from "../destinations/meta-whatsapp/constants"
import { loadDeliveryCase } from "../destinations/meta-whatsapp/delivery-case"
import { standingOf } from "../destinations/meta-whatsapp/eligibility"
import { guided } from "../destinations/meta-whatsapp/guidance"
import { mappedEvent } from "../destinations/meta-whatsapp/mapping"
import type { MetaSimulationDto } from "../destinations/meta-whatsapp/types"
import { marketingAvailability } from "./availability"
import { openManagedConversion } from "./conversion-evidence"
import { findVisibleConversion, getLeadConversion } from "./conversion-query"
import { recordAttempt } from "./conversion-simulator"
import { resolveUncertain } from "./meta-dispatch"

/** Ações de uma pessoa sobre um envio da Meta (ZC-100): prévia, reprocessar e conferir um resultado incerto. */

const REQUEUE = (now: Date) => ({ "marketing.estado": "pendente" as const, "marketing.proximaEm": now, "marketing.token": null, "marketing.reservadaAte": null, situacao: "pendente" as const, impedimentos: [], motivo: null, concluidaEm: null })

/** Mesma avaliação do envio, sem gravar nem chamar a Meta. */
export async function simulateMetaDelivery(ctx: CompanyContext, leadId: string, conversionId: string, conexaoId: string, now = new Date()): Promise<MetaSimulationDto> {
    const { conversion } = await findVisibleConversion(ctx, leadId, conversionId, now)
    const connection = await findConnection(ctx.companyId, conexaoId)
    const eventoMeta = mappedEvent(connection, conversion)
    const none: MetaSimulationDto = { conexaoId, eventoMeta, situacao: null, impedimentos: [] }
    if (!eventoMeta || !conversion.vigente) return none
    const [availability, policy] = await Promise.all([marketingAvailability(ctx.companyId, now), getRetentionPolicy()])
    const item = await loadDeliveryCase({ companyId: conversion.companyId, conversionId: conversion._id, revisao: conversion.revisao, conexaoId: connection._id, eventoMeta, modo: "simulacao" }, { availability, policy, now })
    if (!item) return none
    const standing = standingOf(item.snapshot.avaliacao)
    return { ...none, situacao: standing === "elegivel" ? "simulado" : standing, impedimentos: guided(standing === "expirado" ? ["prazo_vencido"] : item.snapshot.avaliacao.impedimentos) }
}

interface Managed {
    lead: ILead
    delivery: IMarketingConversionDelivery
}

async function findManaged(ctx: CompanyContext, leadId: string, conversionId: string, deliveryId: string, now: Date): Promise<Managed> {
    const { lead, conversion } = await openManagedConversion(ctx, leadId, conversionId, now)
    const delivery = Types.ObjectId.isValid(deliveryId)
        ? ((await MarketingConversionDelivery.findOne({ _id: new Types.ObjectId(deliveryId), companyId: conversion.companyId, conversionId: conversion._id, revisao: conversion.revisao, conexaoId: { $type: "objectId" } }).lean()) as IMarketingConversionDelivery | null)
        : null
    if (!delivery) throw new DomainError(404, "Envio não encontrado")
    return { lead, delivery }
}

async function settle(ctx: CompanyContext, { lead, delivery }: Managed, conversionId: string, depois: Record<string, unknown>): Promise<ConversionDetailDto> {
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "MarketingEnvioMeta", entidadeId: String(delivery._id), acao: "ATUALIZAR", antes: { situacao: delivery.situacao }, depois })
    await publishLeadOrigin(lead)
    return getLeadConversion(ctx, String(lead._id), conversionId)
}

export async function reprocessMetaDelivery(ctx: CompanyContext, leadId: string, conversionId: string, deliveryId: string, now = new Date()): Promise<ConversionDetailDto> {
    const managed = await findManaged(ctx, leadId, conversionId, deliveryId, now)
    const { delivery } = managed
    if (!REPROCESSABLE.includes(delivery.situacao)) throw new DomainError(409, "Este envio não pode ser reprocessado.", "META_DELIVERY_FINAL")
    const saved = await MarketingConversionDelivery.updateOne({ _id: delivery._id, companyId: delivery.companyId, situacao: delivery.situacao, "marketing.token": null }, { $set: REQUEUE(now) })
    if (saved.matchedCount === 0) throw new DomainError(409, "Este envio já está sendo avaliado.", "META_DELIVERY_BUSY")
    return settle(ctx, managed, conversionId, { operacao: "reprocessamento" })
}

/** A pessoa conferiu na Meta: recebido encerra; não recebido libera uma nova tentativa, dentro do prazo. */
export async function resolveMetaDelivery(ctx: CompanyContext, leadId: string, conversionId: string, deliveryId: string, recebido: boolean, now = new Date()): Promise<ConversionDetailDto> {
    const managed = await findManaged(ctx, leadId, conversionId, deliveryId, now)
    const { delivery } = managed
    const policy = await getRetentionPolicy()
    await inTransaction(async (session) => {
        const resolved = delivery.situacao === "incerto" && (await resolveUncertain(delivery.companyId, delivery._id, recebido, now, session))
        if (!resolved) throw new DomainError(409, "Este envio não aguarda conferência.", "META_DELIVERY_NOT_UNCERTAIN")
        const attempt = { "marketing.tentativas": (delivery.marketing.tentativas ?? 0) + 1 }
        await recordAttempt(delivery, recebido ? "aceito" : "pendente", policy, now, session)
        await MarketingConversionDelivery.updateOne({ _id: delivery._id, companyId: delivery.companyId }, { $set: recebido ? { situacao: "aceito", impedimentos: [], motivo: null, concluidaEm: now, ...attempt } : { ...REQUEUE(now), ...attempt } }, { session })
    })
    return settle(ctx, managed, conversionId, { operacao: "conferencia", recebido })
}
