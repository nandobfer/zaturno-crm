import type { ClientSession, Types } from "mongoose"
import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingMetaWhatsAppConnection, type IMarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { destinationKey } from "../../destination-contract"
import { newMarker } from "../../marker"
import { META_EVENT_FACT, META_WHATSAPP_CHANNEL } from "./constants"
import { metaDestination } from "./delivery-case"
import { mappedEvent, modeFor } from "./mapping"

/** Processamentos da Meta para uma ocorrência nova (ZC-100), na mesma transação dela. */

type Occurrence = Pick<IMarketingConversion, "companyId" | "acontecimento" | "eventos" | "ocorridaEm" | "revisao"> & { conversionId: Types.ObjectId }

export async function enqueueMetaDeliveries(occurrence: Occurrence, now: Date, session?: ClientSession): Promise<void> {
    const { companyId, conversionId, revisao, ocorridaEm } = occurrence
    if (!Object.values(META_EVENT_FACT).includes(occurrence.acontecimento)) return
    const connections = (await MarketingMetaWhatsAppConnection.find({ companyId, modo: { $ne: "pausado" } }, "modo ativadaEm datasetId mapeamentos", { session }).lean()) as IMarketingMetaWhatsAppConnection[]
    const docs = connections.flatMap((connection) => {
        const eventoMeta = mappedEvent(connection, occurrence)
        const modo = modeFor(connection, ocorridaEm)
        if (!eventoMeta || !modo) return []
        return [{ companyId, conversionId, revisao, destino: destinationKey(metaDestination(connection, eventoMeta)), modo, canal: META_WHATSAPP_CHANNEL, conexaoId: connection._id, eventoMeta, situacao: "pendente" as const, impedimentos: [], criadaEm: now, concluidaEm: null, marketing: newMarker(now) }]
    })
    if (docs.length > 0) await MarketingConversionDelivery.create(docs, { session, ordered: true })
}

/** A comprovação ou uma autorização mudou: os envios ainda não concluídos desta revisão são avaliados de novo. */
export async function wakeMetaDeliveries(companyId: Types.ObjectId, conversionIds: readonly Types.ObjectId[], now: Date, session?: ClientSession): Promise<void> {
    if (conversionIds.length === 0) return
    await MarketingConversionDelivery.updateMany(
        { companyId, conversionId: { $in: [...conversionIds] }, conexaoId: { $ne: null }, situacao: { $in: ["pendente", "aguardando", "bloqueado", "simulado"] } },
        { $set: { "marketing.estado": "pendente", "marketing.proximaEm": now, "marketing.token": null, "marketing.reservadaAte": null } },
        { session },
    )
}
