import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { REPROCESSABLE, SEND_REASON_LABELS } from "../destinations/meta-whatsapp/constants"
import { guided } from "../destinations/meta-whatsapp/guidance"
import type { ConversionDestinationDto } from "../destinations/meta-whatsapp/types"

/** Situação de cada conversão nos destinos externos (ZC-100), da revisão vigente. */

function toDestination(row: IMarketingConversionDelivery, names: Map<string, string>): ConversionDestinationDto {
    return {
        id: String(row._id),
        conexaoId: String(row.conexaoId),
        conexaoNome: names.get(String(row.conexaoId)) ?? "Vínculo removido",
        eventoMeta: row.eventoMeta!,
        modo: row.modo === "transmissao" ? "transmissao" : "simulacao",
        situacao: row.situacao,
        impedimentos: guided(row.impedimentos),
        motivo: row.motivo ? SEND_REASON_LABELS[row.motivo] : null,
        transmitidaEm: row.transmitidaEm?.toISOString() ?? null,
        tentativas: row.marketing.tentativas ?? 0,
        podeReprocessar: REPROCESSABLE.includes(row.situacao),
    }
}

export async function loadDestinations(docs: ReadonlyArray<Pick<IMarketingConversion, "_id" | "companyId" | "revisao">>): Promise<Map<string, ConversionDestinationDto[]>> {
    const result = new Map<string, ConversionDestinationDto[]>()
    const companyId = docs[0]?.companyId
    if (!companyId) return result
    const rows = (await MarketingConversionDelivery.find({ companyId, conexaoId: { $type: "objectId" }, $or: docs.map((doc) => ({ conversionId: doc._id, revisao: doc.revisao })) }).sort({ criadaEm: 1, _id: 1 }).lean()) as IMarketingConversionDelivery[]
    if (rows.length === 0) return result
    const connections = (await MarketingMetaWhatsAppConnection.find({ companyId, _id: { $in: rows.map((row) => row.conexaoId) } }, "nome").lean()) as unknown as Array<{ _id: unknown; nome: string }>
    const names = new Map(connections.map((item) => [String(item._id), item.nome]))
    for (const row of rows) result.set(String(row.conversionId), [...(result.get(String(row.conversionId)) ?? []), toDestination(row, names)])
    return result
}
