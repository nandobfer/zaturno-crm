import { Types, type PipelineStage } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Appointment } from "@/lib/db/models/Appointment"
import { Lead } from "@/lib/db/models/Lead"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionAttempt, type IMarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingGoogleMapping, type IMarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import { runAfterResponse } from "@/lib/after-response"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { agendaItemFilter } from "@/features/agenda/services/agenda-access"
import { LEAD_SCOPE_FIELDS } from "@/features/funnel/services/lead-access"
import { IMPEDIMENT_LABELS } from "../../conversions/constants"
import { destinationKey } from "../../conversions/destination-contract"
import { newMarker } from "../../conversions/marker"
import { assertMarketing } from "../../services/access"
import { ATTEMPT_PATHS, CONVERSION_PATHS, getRetentionPolicy } from "../../services/policy-service"
import { activeConditions, type RetentionPolicy } from "../../utils/expiration"
import { RETRYABLE_STATUSES, SEND_REASONS, SEND_WARNINGS, TRANSMITTED_STATUSES } from "../constants"
import type { DeliveryQuery, DeliveryRetryData } from "../schemas"
import type { GoogleDeliveryDto, GoogleDeliveryListItemDto } from "../types"
import { googleDestination, newGoogleState } from "./enqueue"
import { processOne } from "./processor"

/** Envios ao Google vistos e comandados por pessoas (ZC-98), sempre dentro dos leads e compromissos que elas alcançam. */

const AUDIT_ENTITY = "MarketingGoogleEnvio"
const notFound = () => new DomainError(404, "Envio não encontrado")
const includes = <T extends string>(list: readonly T[], value: string): value is T => (list as readonly string[]).includes(value)

type Named = Pick<IMarketingGoogleMapping, "_id" | "contaId" | "acaoId" | "contaNome" | "acaoNome" | "configuracao">
type ConversionState = Pick<IMarketingConversion, "_id" | "vigente" | "revisao" | "consolidadaEm">

function toDto(delivery: IMarketingConversionDelivery, conversion: ConversionState, names: ReadonlyMap<string, Named>, duplicated: boolean, canManage: boolean): Omit<GoogleDeliveryDto, "tentativas"> {
    const google = delivery.google!
    const named = names.get(`${google.contaId}:${google.acaoId}`)
    const current = conversion.vigente && delivery.revisao === conversion.revisao
    const transmitted = delivery.modo === "transmissao" && includes(TRANSMITTED_STATUSES, delivery.situacao)
    return {
        id: String(delivery._id),
        modo: delivery.modo,
        revisao: delivery.revisao,
        contaNome: named?.contaNome ?? "Conta removida",
        acaoNome: named?.acaoNome || "Ação sem nome",
        situacao: delivery.situacao,
        impedimentos: delivery.impedimentos.map((codigo) => ({ codigo, texto: IMPEDIMENT_LABELS[codigo] })),
        motivo: google.motivo ? SEND_REASONS[google.motivo].texto : null,
        avisos: google.avisos.map((code) => SEND_WARNINGS[code]),
        ultimaEm: google.ultimaEm?.toISOString() ?? null,
        proximaEm: delivery.marketing.estado === "pendente" ? delivery.marketing.proximaEm.toISOString() : null,
        // A Data Manager API atualiza o valor, mas não desfaz a conversão.
        correcaoExterna: transmitted && (!conversion.vigente || duplicated),
        podeRepetir: canManage && current && delivery.modo !== "validacao_externa" && includes(RETRYABLE_STATUSES, delivery.situacao),
        podeValidar: canManage && current && delivery.modo !== "validacao_externa" && google.mapeamentoId !== null,
    }
}

async function namesOf(companyId: Types.ObjectId): Promise<Map<string, Named>> {
    // Inclui os destinos antigos: o nome guardado é o do último vínculo com aquela ação.
    const mappings = (await MarketingGoogleMapping.find({ companyId }, "contaId acaoId contaNome acaoNome configuracao").lean()) as Named[]
    return new Map(mappings.map((item) => [`${item.contaId}:${item.acaoId}`, item]))
}

/** Destinos de uma conversão que a pessoa já pode ver (ficha). Inclui o que as ocorrências unificadas a ela enviaram. */
export async function googleDeliveriesOf(ctx: CompanyContext, conversion: IMarketingConversion, policy: RetentionPolicy, now: Date, canManage: boolean): Promise<GoogleDeliveryDto[]> {
    const { companyId } = conversion
    const absorbed = (await MarketingConversion.distinct("_id", { companyId, consolidadaEm: conversion._id })) as Types.ObjectId[]
    const deliveries = (await MarketingConversionDelivery.find({ companyId, conversionId: { $in: [conversion._id, ...absorbed] }, "google.acaoId": { $type: "string" } }).sort({ criadaEm: -1, _id: -1 }).lean()) as IMarketingConversionDelivery[]
    if (deliveries.length === 0) return []
    const [names, attempts] = [
        await namesOf(companyId),
        (await MarketingConversionAttempt.find({ companyId, deliveryId: { $in: deliveries.map((item) => item._id) }, $and: activeConditions(policy, "retencaoEvidencias", ATTEMPT_PATHS, now) }).sort({ em: -1, _id: -1 }).lean()) as IMarketingConversionAttempt[],
    ]
    const sentBy = new Map<string, Set<string>>()
    for (const item of deliveries) if (item.modo === "transmissao" && includes(TRANSMITTED_STATUSES, item.situacao)) sentBy.set(item.destino, (sentBy.get(item.destino) ?? new Set()).add(String(item.conversionId)))
    return deliveries.map((delivery) => {
        const own = String(delivery.conversionId) === String(conversion._id)
        const state = own ? conversion : { ...conversion, vigente: false }
        // Marco unificado que só um dos dois enviou continua certo no Google.
        const duplicated = (sentBy.get(delivery.destino)?.size ?? 0) > 1
        const dto = toDto(delivery, state, names, duplicated, canManage && own)
        return {
            ...dto,
            correcaoExterna: own ? dto.correcaoExterna : dto.correcaoExterna && (duplicated || !conversion.vigente),
            tentativas: attempts.filter((item) => String(item.deliveryId) === String(delivery._id)).map((item) => ({ numero: item.numero, revisao: item.revisao, resultado: item.resultado, em: item.em.toISOString() })),
        }
    })
}

type Row = IMarketingConversionDelivery & { conversao: IMarketingConversion; lead: { _id: Types.ObjectId; codigo: string } }

/** Envios cujo lead está no alcance de `marketing.view` ou da gestão de envios, e cujo compromisso a pessoa vê. */
async function visiblePipeline(ctx: CompanyContext, first: Record<string, unknown>, manage: boolean): Promise<PipelineStage[]> {
    const companyId = new Types.ObjectId(ctx.companyId)
    const policy = await getRetentionPolicy()
    const own = { companyId, "google.acaoId": { $type: "string" } }
    // O alcance do funil vale sempre; comandar envios soma o alcance dessa permissão.
    const scopes = [await ctx.scopedFilter("funnel.view", LEAD_SCOPE_FIELDS), await ctx.scopedFilter(manage || !ctx.can("marketing.view") ? "marketing.manage_sends" : "marketing.view", LEAD_SCOPE_FIELDS)]
    const linked = ctx.can("agenda.own") ? await MarketingConversion.distinct("appointmentId", { companyId, appointmentId: { $ne: null } }) : []
    const allowed = linked.length > 0 ? await Appointment.distinct("_id", { $and: [await agendaItemFilter(ctx), { companyId, _id: { $in: linked } }] }) : []
    return [
        { $match: { ...own, ...first } },
        { $sort: { criadaEm: -1, _id: -1 } },
        {
            $lookup: {
                from: MarketingConversion.collection.name,
                localField: "conversionId",
                foreignField: "_id",
                as: "conversao",
                pipeline: [{ $match: { companyId, $and: [...activeConditions(policy, "retencaoJornada", CONVERSION_PATHS, new Date()), { $or: [{ appointmentId: null }, { appointmentId: { $in: allowed } }] }] } }],
            },
        },
        { $unwind: "$conversao" },
        { $lookup: { from: Lead.collection.name, localField: "conversao.leadId", foreignField: "_id", as: "lead", pipeline: [{ $match: { $and: scopes } }, { $project: { codigo: 1 } }] } },
        { $unwind: "$lead" },
    ]
}

function assertCanSee(ctx: CompanyContext): void {
    assertMarketing(ctx, "marketing.view", "marketing.manage_sends")
    assertMarketing(ctx, "funnel.view")
}

export async function listDeliveries(ctx: CompanyContext, { page, limit, situacao }: DeliveryQuery): Promise<{ items: GoogleDeliveryListItemDto[]; page: number; limit: number; total: number }> {
    assertCanSee(ctx)
    await dbConnect()
    const base = await visiblePipeline(ctx, situacao ? { situacao } : {}, false)
    const [result] = await MarketingConversionDelivery.aggregate<{ rows: Row[]; total: Array<{ n: number }> }>([...base, { $facet: { rows: [{ $skip: (page - 1) * limit }, { $limit: limit }], total: [{ $count: "n" }] } }] as PipelineStage[])
    const names = await namesOf(new Types.ObjectId(ctx.companyId))
    const canManage = ctx.can("marketing.manage_sends")
    const items = (result?.rows ?? []).map((row): GoogleDeliveryListItemDto => ({
        ...toDto(row, row.conversao, names, false, canManage),
        leadId: String(row.lead._id),
        leadCodigo: row.lead.codigo,
        acontecimento: row.conversao.acontecimento,
        eventos: row.conversao.eventos.map((event) => event.nome),
        ocorridaEm: row.conversao.ocorridaEm.toISOString(),
    }))
    return { items, page, limit, total: result?.total[0]?.n ?? 0 }
}

async function openDelivery(ctx: CompanyContext, id: string, manage: boolean): Promise<Row> {
    if (!Types.ObjectId.isValid(id)) throw notFound()
    await dbConnect()
    const [row] = await MarketingConversionDelivery.aggregate<Row>(await visiblePipeline(ctx, { _id: new Types.ObjectId(id) }, manage))
    if (!row) throw notFound()
    return row
}

export async function getDelivery(ctx: CompanyContext, id: string, now = new Date()): Promise<GoogleDeliveryDto> {
    assertCanSee(ctx)
    const row = await openDelivery(ctx, id, false)
    const all = await googleDeliveriesOf(ctx, row.conversao, await getRetentionPolicy(), now, ctx.can("marketing.manage_sends"))
    return all.find((item) => item.id === id) ?? { ...toDto(row, row.conversao, await namesOf(row.companyId), false, false), tentativas: [] }
}

async function audit(ctx: CompanyContext, delivery: { _id: Types.ObjectId }, operacao: string, extra: Record<string, unknown> = {}): Promise<void> {
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: AUDIT_ENTITY, entidadeId: String(delivery._id), acao: "EXECUTAR", depois: { operacao, ...extra } })
}

const processSoon = (delivery: Pick<IMarketingConversionDelivery, "_id" | "companyId" | "conversionId">) => runAfterResponse("marketing-google-envio", () => processOne(delivery))

const assertCurrent = ({ conversao, revisao }: Row) => {
    if (!conversao.vigente || conversao.revisao !== revisao) throw new DomainError(409, "Este marco foi cancelado ou corrigido depois. Use o envio mais recente.", "MARKETING_GOOGLE_OUTDATED")
}

/** Avalia de novo ou reenvia com a mesma identidade. Depois de um resultado incerto, só com a conferência da pessoa. */
export async function retryDelivery(ctx: CompanyContext, id: string, { confirmarIncerto }: DeliveryRetryData, now = new Date()): Promise<GoogleDeliveryDto> {
    assertMarketing(ctx, "marketing.manage_sends")
    assertCanSee(ctx)
    const row = await openDelivery(ctx, id, true)
    assertCurrent(row)
    if (row.modo === "validacao_externa" || !includes(RETRYABLE_STATUSES, row.situacao)) throw new DomainError(409, "Este envio não pode ser repetido na situação atual", "MARKETING_GOOGLE_NOT_RETRYABLE")
    if (row.situacao === "incerto" && !confirmarIncerto) throw new DomainError(409, "O Google pode já ter recebido este marco. Confira no Google Ads e confirme para enviar de novo.", "MARKETING_GOOGLE_UNCERTAIN")
    const saved = await MarketingConversionDelivery.updateOne(
        { _id: row._id, companyId: row.companyId, situacao: row.situacao, "marketing.token": null },
        { $set: { situacao: "pendente", impedimentos: [], concluidaEm: null, "marketing.estado": "pendente", "marketing.proximaEm": now, "marketing.reservadaAte": null, "google.motivo": null, "google.falhas": 0, "google.loteMaximo": null } },
    )
    if (saved.matchedCount === 0) throw new DomainError(409, "Este envio está sendo processado agora. Aguarde o resultado.", "MARKETING_GOOGLE_BUSY")
    await audit(ctx, row, "repetir", { situacaoAnterior: row.situacao, confirmarIncerto })
    processSoon(row)
    return getDelivery(ctx, id, now)
}

/** Validação avulsa com a configuração atual do vínculo: os dados vão ao Google, nada é registrado lá. */
export async function validateDelivery(ctx: CompanyContext, id: string, now = new Date()): Promise<GoogleDeliveryDto> {
    assertMarketing(ctx, "marketing.manage_sends")
    assertCanSee(ctx)
    const row = await openDelivery(ctx, id, true)
    assertCurrent(row)
    const mapping = row.google?.mapeamentoId ? ((await MarketingGoogleMapping.findOne({ _id: row.google.mapeamentoId, companyId: row.companyId }).lean()) as IMarketingGoogleMapping | null) : null
    if (!mapping) throw new DomainError(409, "Este marco ainda não foi ligado a um vínculo. Resolva o impedimento e avalie de novo.", "MARKETING_GOOGLE_NO_MAPPING")
    const own = { companyId: row.companyId, conversionId: row.conversionId, revisao: row.revisao, destino: destinationKey(googleDestination(mapping.contaId, mapping.acaoId)), modo: "validacao_externa" as const }
    const state = { situacao: "pendente" as const, impedimentos: [], concluidaEm: null, marketing: newMarker(now), google: newGoogleState(mapping.contaId, mapping.acaoId, mapping._id) }
    const existing = (await MarketingConversionDelivery.findOne(own, "marketing.estado").lean()) as Pick<IMarketingConversionDelivery, "_id" | "marketing"> | null
    if (existing?.marketing.estado === "pendente") throw new DomainError(409, "A validação deste marco já está em andamento", "MARKETING_GOOGLE_BUSY")
    const _id = existing?._id ?? new Types.ObjectId()
    if (existing) await MarketingConversionDelivery.updateOne({ _id, companyId: row.companyId, "marketing.estado": { $ne: "pendente" } }, { $set: state })
    else
        await MarketingConversionDelivery.create({ _id, ...own, criadaEm: now, ...state }).catch((error: unknown) => {
            if ((error as { code?: number }).code === 11000) throw new DomainError(409, "A validação deste marco já está em andamento", "MARKETING_GOOGLE_BUSY")
            throw error
        })
    await audit(ctx, { _id }, "validar", { conta: mapping.contaNome, acao: mapping.acaoNome, configuracao: mapping.configuracao })
    processSoon({ _id, companyId: row.companyId, conversionId: row.conversionId })
    return getDelivery(ctx, String(_id), now)
}
