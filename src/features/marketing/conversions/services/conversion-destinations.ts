import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingMetaDispatch, type IMarketingMetaDispatch } from "@/lib/db/models/MarketingMetaDispatch"
import { MarketingMetaWebConnection } from "@/lib/db/models/MarketingMetaWebConnection"
import { MarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { META_WEB_CHANNEL } from "../destinations/meta-web/constants"
import { webGuided } from "../destinations/meta-web/guidance"
import { REPROCESSABLE, SEND_REASON_LABELS } from "../destinations/meta-whatsapp/constants"
import { guided } from "../destinations/meta-whatsapp/guidance"
import type { ConversionDestinationDto } from "../destinations/meta-whatsapp/types"

/** Situação de cada conversão nos destinos externos (ZC-100), da revisão vigente, e o envio incerto que ainda a impede. */

interface Named {
    nome: string
    /** O site do vínculo já usa o Pixel. */
    pixel: boolean
}

/** Só depois de avaliado: a chave comum disponível não comprova que a Meta juntou os dois eventos. */
function pixelKey({ situacao, impedimentos }: IMarketingConversionDelivery, { pixel }: Named): ConversionDestinationDto["chavePixel"] {
    if (impedimentos.includes("pixel_sem_chave")) return "ausente"
    return pixel && ["simulado", "aceito", "incerto"].includes(situacao) ? "presente" : null
}

function toDestination(row: IMarketingConversionDelivery, names: Map<string, Named>, formulario: boolean, conferencia: string | null, versaoAnterior: boolean): ConversionDestinationDto {
    const web = row.canal === META_WEB_CHANNEL
    const connection = names.get(String(row.conexaoId))
    return {
        id: String(row._id),
        canal: web ? "meta_web" : "meta_whatsapp",
        conexaoId: String(row.conexaoId),
        conexaoNome: connection?.nome ?? "Vínculo removido",
        eventoMeta: row.eventoMeta!,
        modo: row.modo === "transmissao" ? "transmissao" : "simulacao",
        situacao: row.situacao,
        impedimentos: (web ? webGuided : guided)(row.impedimentos),
        motivo: row.motivo ? SEND_REASON_LABELS[row.motivo] : null,
        transmitidaEm: row.transmitidaEm?.toISOString() ?? null,
        tentativas: row.marketing.tentativas ?? 0,
        proximaTentativaEm: row.situacao === "pendente" && row.marketing.estado === "pendente" ? (row.marketing.proximaEm?.toISOString() ?? null) : null,
        chavePixel: web && formulario && connection ? pixelKey(row, connection) : null,
        podeReprocessar: !versaoAnterior && REPROCESSABLE.includes(row.situacao),
        conferencia,
        versaoAnterior,
    }
}

export async function loadDestinations(docs: ReadonlyArray<Pick<IMarketingConversion, "_id" | "companyId" | "revisao" | "acontecimento">>): Promise<Map<string, ConversionDestinationDto[]>> {
    const result = new Map<string, ConversionDestinationDto[]>()
    const companyId = docs[0]?.companyId
    if (!companyId) return result
    const uncertain = (await MarketingMetaDispatch.find({ companyId, conversionIds: { $in: docs.map((doc) => doc._id) }, situacao: "incerta" }).lean()) as IMarketingMetaDispatch[]
    const waiting = new Map(uncertain.map((item) => [String(item.deliveryId), item]))
    const rows = (await MarketingConversionDelivery.find({ companyId, conexaoId: { $type: "objectId" }, $or: [...docs.map((doc) => ({ conversionId: doc._id, revisao: doc.revisao })), ...(uncertain.length > 0 ? [{ _id: { $in: uncertain.map((item) => item.deliveryId) } }] : [])] }).sort({ criadaEm: 1, _id: 1 }).lean()) as IMarketingConversionDelivery[]
    if (rows.length === 0) return result
    const linked = { companyId, _id: { $in: rows.map((row) => row.conexaoId) } }
    const hasWeb = rows.some((row) => row.canal === META_WEB_CHANNEL)
    const connections = (await Promise.all([MarketingMetaWhatsAppConnection.find(linked, "nome").lean(), hasWeb ? MarketingMetaWebConnection.find(linked, "nome pixel").lean() : []])).flat() as unknown as Array<{ _id: unknown; nome: string; pixel?: { modo: string } }>
    const names = new Map(connections.map((item) => [String(item._id), { nome: item.nome, pixel: item.pixel?.modo === "existente" }]))
    for (const row of rows) {
        const dispatch = waiting.get(String(row._id))
        // Depois de uma mescla, o envio incerto pode ser da ocorrência consolidada nesta.
        const owned = new Set([row.conversionId, ...(dispatch?.conversionIds ?? [])].map(String))
        for (const doc of docs.filter((item) => owned.has(String(item._id)))) {
            const current = String(row.conversionId) === String(doc._id) && row.revisao === doc.revisao
            if (current || dispatch) result.set(String(doc._id), [...(result.get(String(doc._id)) ?? []), toDestination(row, names, doc.acontecimento === "submissao_site", dispatch?.token ?? null, !current)])
        }
    }
    return result
}
