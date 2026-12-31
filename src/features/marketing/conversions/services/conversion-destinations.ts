import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingMetaDispatch, type IMarketingMetaDispatch } from "@/lib/db/models/MarketingMetaDispatch"
import { MarketingMetaWebConnection } from "@/lib/db/models/MarketingMetaWebConnection"
import { MarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { META_WEB_CHANNEL } from "../destinations/meta-web/constants"
import { webGuided } from "../destinations/meta-web/guidance"
import { retryable } from "../../dashboard/evidence"
import { SEND_REASON_LABELS } from "../destinations/meta-whatsapp/constants"
import { guidanceFor } from "../destinations/meta-conversion-leads/guidance"
import { guided } from "../destinations/meta-whatsapp/guidance"
import type { ConversionDestinationDto } from "../destinations/meta-whatsapp/types"
import { hasFormStage } from "./meta-queues"

/** Revisão vigente, envios incertos e aceites anteriores de Formulários. */

function toDestination(row: IMarketingConversionDelivery, names: Map<string, string>, conferencia: string | null, versaoAnterior: boolean): ConversionDestinationDto {
    const web = row.canal === META_WEB_CHANNEL
    return {
        id: String(row._id),
        canal: row.formularioMeta ? "meta_conversion_leads" : web ? "meta_web" : "meta_whatsapp",
        ...(row.formularioMeta ? { formularioMeta: {
            etapa: row.formularioMeta.etapa, datasetId: row.formularioMeta.datasetId,
            proximaEm: row.marketing.estado === "pendente" ? row.marketing.proximaEm.toISOString() : null,
        } } : {}),
        conexaoId: String(row.conexaoId),
        conexaoNome: row.formularioMeta?.nome ?? names.get(String(row.conexaoId)) ?? "Vínculo removido",
        eventoMeta: row.formularioMeta?.etapa ?? row.eventoMeta!,
        modo: row.modo === "transmissao" ? "transmissao" : "simulacao",
        situacao: row.situacao,
        impedimentos: row.formularioMeta ? guided(row.impedimentos).map(i => ({ ...i, orientacao: guidanceFor(i.codigo) })) : (web ? webGuided : guided)(row.impedimentos),
        motivo: row.motivo ? SEND_REASON_LABELS[row.motivo] : null,
        transmitidaEm: row.transmitidaEm?.toISOString() ?? null,
        tentativas: row.marketing.tentativas ?? 0,
        proximaTentativaEm: (row.situacao === "pendente" || (row.formularioMeta && row.situacao === "aguardando")) && row.marketing.estado === "pendente" ? (row.marketing.proximaEm?.toISOString() ?? null) : null,
        chavePixel: row.chavePixel && row.chavePixel !== "nao_se_aplica" ? row.chavePixel : null,
        podeReprocessar: !versaoAnterior && !conferencia && retryable(row),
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
        companyId, conexaoId: { $type: "objectId" },
        $or: [
            ...docs.map((doc) => ({ conversionId: doc._id, revisao: doc.revisao })),
            { conversionId: { $in: docs.map(doc => doc._id) }, ...hasFormStage, situacao: "aceito", modo: "transmissao" },
            ...(uncertain.length > 0 ? [{ _id: { $in: uncertain.map((item) => item.deliveryId) } }] : []),
        ],
    }).sort({ criadaEm: 1, _id: 1 }).lean()) as IMarketingConversionDelivery[]
    if (rows.length === 0) return result
    const linked = { companyId, _id: { $in: rows.map((row) => row.conexaoId) } }
    const hasWeb = rows.some((row) => row.canal === META_WEB_CHANNEL)
    const connections = (await Promise.all([MarketingMetaWhatsAppConnection.find(linked, "nome").lean(), hasWeb ? MarketingMetaWebConnection.find(linked, "nome").lean() : []])).flat() as unknown as Array<{ _id: unknown; nome: string }>
    const names = new Map(connections.map((item) => [String(item._id), item.nome]))
    for (const row of rows) {
        const dispatch = waiting.get(String(row._id))
        // Depois de uma mescla, o envio incerto pode ser da ocorrência consolidada nesta.
        const owned = new Set([row.conversionId, ...(dispatch?.conversionIds ?? [])].map(String))
        for (const doc of docs.filter((item) => owned.has(String(item._id)))) {
            const current = String(row.conversionId) === String(doc._id) && row.revisao === doc.revisao
            const accepted = row.formularioMeta && row.situacao === "aceito" && row.modo === "transmissao"
            if (current || dispatch || accepted) result.set(String(doc._id), [...(result.get(String(doc._id)) ?? []), toDestination(row, names, dispatch?.token ?? null, !current)])
        }
    }
    return result
}
