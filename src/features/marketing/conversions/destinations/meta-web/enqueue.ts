import type { ClientSession, Types } from "mongoose"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingMetaWebConnection, type IMarketingMetaWebConnection } from "@/lib/db/models/MarketingMetaWebConnection"
import { destinationKey } from "../../destination-contract"
import { newMarker } from "../../marker"
import { META_WEB_CHANNEL } from "./constants"
import { findSubmission, metaWebDestination } from "./delivery-case"
import { routeFact } from "./mapping"

/** Processamentos da Meta Ads para uma ocorrência nova (ZC-99), na mesma transação dela. */

type Occurrence = Pick<IMarketingConversion, "companyId" | "acontecimento" | "eventos" | "ocorridaEm" | "revisao" | "leadId" | "submissaoId"> & { conversionId: Types.ObjectId }

export async function enqueueMetaWebDeliveries(occurrence: Occurrence, now: Date, session?: ClientSession): Promise<void> {
    const { companyId, conversionId, revisao } = occurrence
    const connections = (await MarketingMetaWebConnection.find({ companyId, modo: { $in: ["simulacao", "transmissao"] } }, "modo ativadaEm datasetId siteIds mapeamentos", { session }).lean()) as IMarketingMetaWebConnection[]
    if (connections.length === 0) return
    const formulario = occurrence.acontecimento === "submissao_site"
    const lead = formulario ? null : ((await Lead.findOne({ _id: occurrence.leadId, companyId }, "submissaoOrigemId", { session }).lean()) as Pick<ILead, "submissaoOrigemId"> | null)
    const submission = await findSubmission(companyId, formulario ? occurrence.submissaoId : lead?.submissaoOrigemId, session)
    const docs = routeFact(connections, occurrence, { formulario, siteId: submission?.siteId ?? null }).map(({ connection, eventoMeta, modo }) => ({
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
    if (docs.length > 0) await MarketingConversionDelivery.create(docs, { session, ordered: true })
}
