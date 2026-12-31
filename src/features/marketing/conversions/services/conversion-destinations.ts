import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingMetaDispatch, type IMarketingMetaDispatch } from "@/lib/db/models/MarketingMetaDispatch"
import { MarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { REPROCESSABLE, SEND_REASON_LABELS } from "../destinations/meta-whatsapp/constants"
import { guidanceFor } from "../destinations/meta-conversion-leads/guidance"
import { guided } from "../destinations/meta-whatsapp/guidance"
import type { ConversionDestinationDto } from "../destinations/meta-whatsapp/types"

/** Situação de cada conversão nos destinos externos (ZC-100), da revisão vigente, e o envio incerto que ainda a impede. */

function toDestination(row: IMarketingConversionDelivery, names: Map<string, string>, conferencia: string | null, versaoAnterior: boolean): ConversionDestinationDto {
    return {
        id: String(row._id),
        conexaoId: String(row.conexaoId),
        ...(row.formularioMeta
            ? {
                  formularioMeta: {
                      etapa: row.formularioMeta.etapa,
                      datasetId: row.formularioMeta.datasetId,
                      proximaEm: row.marketing.estado === "pendente" ? row.marketing.proximaEm.toISOString() : null,
                  },
              }
            : {}),
        conexaoNome: row.formularioMeta?.nome ?? names.get(String(row.conexaoId)) ?? "Vínculo removido",
        eventoMeta: row.eventoMeta,
        modo: row.modo === "transmissao" ? "transmissao" : "simulacao",
        situacao: row.situacao,
        impedimentos: guided(row.impedimentos).map((i) => (row.formularioMeta ? { ...i, orientacao: guidanceFor(i.codigo) } : i)),
        motivo: row.motivo ? SEND_REASON_LABELS[row.motivo] : null,
        transmitidaEm: row.transmitidaEm?.toISOString() ?? null,
        tentativas: row.marketing.tentativas ?? 0,
        podeReprocessar: !versaoAnterior && REPROCESSABLE.includes(row.situacao),
        conferencia,
        versaoAnterior,
    }
}

export async function loadDestinations(docs: ReadonlyArray<Pick<IMarketingConversion, "_id" | "companyId" | "revisao">>): Promise<Map<string, ConversionDestinationDto[]>> {
    const result = new Map<string, ConversionDestinationDto[]>()
    const companyId = docs[0]?.companyId
    if (!companyId) return result
    const uncertain = (await MarketingMetaDispatch.find({ companyId, conversionIds: { $in: docs.map((doc) => doc._id) }, situacao: "incerta" }).lean()) as IMarketingMetaDispatch[]
    const waiting = new Map(uncertain.map((item) => [String(item.deliveryId), item]))
    const rows = (await MarketingConversionDelivery.find({
        companyId,
        conexaoId: { $type: "objectId" },
        $or: [
            ...docs.map((doc) => ({ conversionId: doc._id, revisao: doc.revisao })),
            ...(uncertain.length > 0 ? [{ _id: { $in: uncertain.map((item) => item.deliveryId) } }] : []),
        ],
    })
        .sort({ criadaEm: 1, _id: 1 })
        .lean()) as IMarketingConversionDelivery[]
    if (rows.length === 0) return result
    const connections = (await MarketingMetaWhatsAppConnection.find({ companyId, _id: { $in: rows.map((row) => row.conexaoId) } }, "nome").lean()) as unknown as Array<{
        _id: unknown
        nome: string
    }>
    const names = new Map(connections.map((item) => [String(item._id), item.nome]))
    for (const row of rows) {
        const dispatch = waiting.get(String(row._id))
        // Depois de uma mescla, o envio incerto pode ser da ocorrência consolidada nesta.
        const owned = new Set([row.conversionId, ...(dispatch?.conversionIds ?? [])].map(String))
        for (const doc of docs.filter((item) => owned.has(String(item._id)))) {
            const current = String(row.conversionId) === String(doc._id) && row.revisao === doc.revisao
            if (current || dispatch) result.set(String(doc._id), [...(result.get(String(doc._id)) ?? []), toDestination(row, names, dispatch?.token ?? null, !current)])
        }
    }
    return result
}
