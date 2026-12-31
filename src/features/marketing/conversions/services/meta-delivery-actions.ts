import {observeDashboard} from "@/lib/analytics/metrics"
import { Types } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import type { ILead } from "@/lib/db/models/Lead"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingMetaDispatch } from "@/lib/db/models/MarketingMetaDispatch"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { publishLeadOrigin } from "../../services/events"
import { getRetentionPolicy } from "../../services/policy-service"
import { findConnection as findWebConnection } from "../destinations/meta-web/connection-service"
import { mark } from "../destinations/meta-conversion-leads/telemetry"
import { META_WEB_CHANNEL } from "../destinations/meta-web/constants"
import { loadWebCase } from "../destinations/meta-web/delivery-case"
import { webStanding } from "../destinations/meta-web/eligibility"
import { webGuided } from "../destinations/meta-web/guidance"
import { mappedWebEvent } from "../destinations/meta-web/mapping"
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
import { countAcceptance, countConclusion, countWebAcceptance, countWebConclusion } from "./meta-fact"

/** Ações de uma pessoa sobre um envio da Meta (ZC-100 e ZC-99): prévia, reprocessar e conferir um resultado incerto. */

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

/** A mesma prévia para um vínculo da Meta Ads (ZC-99). */
export async function simulateMetaWebDelivery(ctx: CompanyContext, leadId: string, conversionId: string, conexaoId: string, now = new Date()): Promise<MetaSimulationDto> {
    const { conversion } = await findVisibleConversion(ctx, leadId, conversionId, now)
    const connection = await findWebConnection(ctx.companyId, conexaoId)
    const eventoMeta = mappedWebEvent(connection, conversion)
    const none: MetaSimulationDto = { conexaoId, eventoMeta, situacao: null, impedimentos: [] }
    if (!eventoMeta || !conversion.vigente) return none
    const [availability, policy] = await Promise.all([marketingAvailability(ctx.companyId, now), getRetentionPolicy()])
    const item = await loadWebCase({ companyId: conversion.companyId, conversionId: conversion._id, revisao: conversion.revisao, conexaoId: connection._id, eventoMeta, modo: "simulacao" }, { availability, policy, now })
    if (!item) return none
    const standing = webStanding(item.snapshot.avaliacao)
    return { ...none, situacao: standing === "elegivel" ? "simulado" : standing, impedimentos: webGuided(standing === "expirado" ? ["prazo_vencido"] : item.snapshot.avaliacao.impedimentos) }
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

export async function reprocessMetaDelivery(ctx: CompanyContext, leadId: string, conversionId: string, deliveryId: string, now = new Date(),seen?:{tentativas:number;situacao:string}): Promise<ConversionDetailDto> {
    const managed = await findManaged(ctx, leadId, conversionId, deliveryId, now)
    const { delivery } = managed
    if (!REPROCESSABLE.includes(delivery.situacao)) throw new DomainError(409, "Este envio não pode ser reprocessado.", "META_DELIVERY_FINAL")
    const conflict=()=>new DomainError(409,'O envio mudou ou ainda está impedido. Atualize o diagnóstico.')
    if(!seen||seen.tentativas!==delivery.marketing.tentativas||seen.situacao!==delivery.situacao||delivery.modo==='validacao_externa')throw conflict()
    const context={availability:await marketingAvailability(ctx.companyId,now),policy:await getRetentionPolicy(),now}
    const target={...delivery,modo:delivery.modo}
    if(await MarketingMetaDispatch.exists({companyId:delivery.companyId,conversionIds:delivery.conversionId,situacao:{$ne:'livre'}}))throw conflict()
    if(delivery.canal===META_WEB_CHANNEL){const item=await loadWebCase(target,context);if(!item||webStanding(item.snapshot.avaliacao)!=='elegivel')throw conflict()}
    else {const eventoMeta=delivery.eventoMeta;if(eventoMeta!=='QualifiedLead'&&eventoMeta!=='Purchase')throw conflict();const item=await loadDeliveryCase({...target,eventoMeta},context);if(!item||standingOf(item.snapshot.avaliacao)!=='elegivel')throw conflict()}
    const saved = await MarketingConversionDelivery.updateOne({ _id: delivery._id, companyId: delivery.companyId, revisao:delivery.revisao,situacao: delivery.situacao,"marketing.tentativas":seen.tentativas, "marketing.token": null }, { $set: REQUEUE(now) })
    if (saved.matchedCount === 0) throw new DomainError(409, "Este envio já está sendo avaliado.", "META_DELIVERY_BUSY")
    const result=await settle(ctx, managed, conversionId, { operacao: "reprocessamento" })
    observeDashboard('ads_painel','recuperacao',+now)
    return result
}

/** O envio que mantém este resultado impedido, mesmo de uma versão anterior ou de uma ocorrência consolidada nesta. */
async function findDispatched(ctx: CompanyContext, leadId: string, conversionId: string, deliveryId: string, now: Date) {
    const { lead, conversion } = await openManagedConversion(ctx, leadId, conversionId, now)
    const { companyId } = conversion
    const id = Types.ObjectId.isValid(deliveryId) ? new Types.ObjectId(deliveryId) : null
    const dispatched = id && (await MarketingMetaDispatch.exists({ companyId, conversionIds: conversion._id, deliveryId: id }))
    const delivery = id && dispatched ? ((await MarketingConversionDelivery.findOne({ _id: id, companyId }).lean()) as IMarketingConversionDelivery | null) : null
    if (!delivery) throw new DomainError(404, "Envio não encontrado")
    return { lead, delivery, conversion }
}

/**
 * A pessoa conferiu na Meta a tentativa mostrada: recebida encerra; não recebida libera uma nova, dentro do prazo. Só a
 * versão atual do resultado volta para a fila: a anterior foi cancelada e nunca é enviada.
 */
export async function resolveMetaDelivery(ctx: CompanyContext, leadId: string, conversionId: string, deliveryId: string, { recebido, tentativa }: { recebido: boolean; tentativa: string }, now = new Date()): Promise<ConversionDetailDto> {
    const { lead, delivery, conversion } = await findDispatched(ctx, leadId, conversionId, deliveryId, now)
    const { companyId } = delivery
    const policy = await getRetentionPolicy()
    await inTransaction(async (session) => {
        if (!(await resolveUncertain(companyId, delivery._id, tentativa, recebido, now, session))) throw new DomainError(409, "Esta tentativa não aguarda mais conferência. Recarregue e confira a situação atual.", "META_DELIVERY_NOT_UNCERTAIN")
        const current = (await MarketingConversion.findOne({ _id: conversion._id, companyId, vigente: true }, "revisao", { session }).lean()) as { revisao: number } | null
        const requeue = !recebido && String(delivery.conversionId) === String(conversion._id) && current?.revisao === delivery.revisao
        const closed = { situacao: recebido ? ("aceito" as const) : ("substituido" as const), impedimentos: [], motivo: null, concluidaEm: now }
        await recordAttempt(delivery, requeue ? "pendente" : closed.situacao, policy, now, session)
        await MarketingConversionDelivery.updateOne({ _id: delivery._id, companyId }, { $set: { ...(requeue ? REQUEUE(now) : closed), "marketing.tentativas": (delivery.marketing.tentativas ?? 0) + 1 } }, { session })
        // Os envios atuais parados só por esta dúvida são avaliados de novo com a resposta.
        if (current) await MarketingConversionDelivery.updateMany({ companyId, conversionId: conversion._id, revisao: current.revisao, _id: { $ne: delivery._id }, conexaoId: { $ne: null }, situacao: "bloqueado", impedimentos: "resultado_incerto" }, { $set: REQUEUE(now) }, { session })
    })
    if (recebido && delivery.formularioMeta) {
        await mark(companyId, conversion._id, "aceito")
    } else if (recebido) {
        const web = delivery.canal === META_WEB_CHANNEL
        await (web ? countWebConclusion : countConclusion)(companyId, conversion._id, "aceito", conversion.ocorridaEm, null)
        await (web ? countWebAcceptance : countAcceptance)(companyId, conversion._id)
    }
    return settle(ctx, { lead, delivery }, conversionId, { operacao: "conferencia", recebido, revisao: delivery.revisao })
}
