import type { ClientSession, Types } from "mongoose"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingMetaWebConnection, type IMarketingMetaWebConnection } from "@/lib/db/models/MarketingMetaWebConnection"
import type { DeliveryStatus } from "../../constants"
import { destinationKey } from "../../destination-contract"
import { newMarker } from "../../marker"
import { META_WEB_CHANNEL } from "./constants"
import { findSubmission, metaWebDestination } from "./delivery-case"
import { routeFact } from "./mapping"

/** Processamentos da Meta Ads para uma ocorrência nova (ZC-99), na mesma transação dela. */

type Occurrence = Pick<IMarketingConversion, "companyId" | "acontecimento" | "eventos" | "ocorridaEm" | "revisao" | "leadId" | "submissaoId"> & { conversionId: Types.ObjectId }

/** Só o que ainda não foi à Meta pode dar lugar a outro destino. */
const REPLACEABLE: DeliveryStatus[] = ["pendente", "aguardando", "bloqueado", "simulado", "expirado", "falha"]

async function deliveriesOf(occurrence: Occurrence, now: Date, session?: ClientSession) {
    const { companyId, conversionId, revisao } = occurrence
    const connections = (await MarketingMetaWebConnection.find({ companyId, modo: { $in: ["simulacao", "transmissao"] } }, "modo ativadaEm datasetId siteIds semSite alcance mapeamentos", { session }).lean()) as IMarketingMetaWebConnection[]
    if (connections.length === 0) return []
    const formulario = occurrence.acontecimento === "submissao_site"
    const lead = formulario ? null : ((await Lead.findOne({ _id: occurrence.leadId, companyId }, "submissaoOrigemId", { session }).lean()) as Pick<ILead, "submissaoOrigemId"> | null)
    const submission = await findSubmission(companyId, formulario ? occurrence.submissaoId : lead?.submissaoOrigemId, session)
    return routeFact(connections, occurrence, { formulario, siteId: submission?.siteId ?? null }).map(({ connection, eventoMeta, modo }) => ({
        companyId,
        conversionId,
        revisao,
        destino: destinationKey(metaWebDestination(connection, eventoMeta)),
        modo,
        canal: META_WEB_CHANNEL,
        conexaoId: connection._id,
        eventoMeta,
        situacao: "pendente" as const,
        impedimentos: [],
        criadaEm: now,
        concluidaEm: null,
        marketing: newMarker(now),
    }))
}

export async function enqueueMetaWebDeliveries(occurrence: Occurrence, now: Date, session?: ClientSession): Promise<void> {
    const docs = await deliveriesOf(occurrence, now, session)
    if (docs.length > 0) await MarketingConversionDelivery.create(docs, { session, ordered: true })
}

/** O horário ou os eventos da mesma revisão mudaram: sai da fila o destino que deixou de valer e entra o que passou a valer. */
export async function reconcileMetaWebDeliveries(occurrence: Occurrence, now: Date, session?: ClientSession): Promise<void> {
    const { companyId, conversionId, revisao } = occurrence
    const keyOf = ({ destino, modo }: { destino: string; modo: string }) => `${modo}|${destino}`
    const wanted = await deliveriesOf(occurrence, now, session)
    const existing = (await MarketingConversionDelivery.find({ companyId, conversionId, revisao, canal: META_WEB_CHANNEL }, "destino modo situacao", { session }).lean()) as Array<Pick<IMarketingConversionDelivery, "_id" | "destino" | "modo" | "situacao">>
    const valid = new Set(wanted.map(keyOf))
    const stale = existing.filter((item) => !valid.has(keyOf(item)) && REPLACEABLE.includes(item.situacao)).map((item) => item._id)
    if (stale.length > 0) await MarketingConversionDelivery.updateMany({ companyId, _id: { $in: stale } }, { $set: { situacao: "substituido", impedimentos: [], concluidaEm: now, "marketing.estado": "feito", "marketing.token": null, "marketing.reservadaAte": null } }, { session })
    const known = new Set(existing.map(keyOf))
    const missing = wanted.filter((item) => !known.has(keyOf(item)))
    if (missing.length > 0) await MarketingConversionDelivery.create(missing, { session, ordered: true })
}
