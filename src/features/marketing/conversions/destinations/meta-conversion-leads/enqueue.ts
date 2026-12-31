import type { ClientSession, Types } from "mongoose"
import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { MarketingMetaForm } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaConversionLeadsConnection as Connections, type LeadConnection } from "@/lib/db/models/MarketingMetaConversionLeadsConnection"
import { MarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { newMarker } from "../../marker"
import { destinationKey } from "../../destination-contract"
import { CHANNEL } from "./constants"
import { modeFor } from "../meta-whatsapp/mapping"
import { destination, stageIndex } from "./mapping"

import type { FactInput } from "../../services/occurrence-service"
export async function enqueueStages(fact: FactInput & Pick<IMarketingConversion, "eventos" | "revisao"> & { conversionId: Types.ObjectId }, now: Date, session?: ClientSession) {
    const { companyId, conversionId, revisao, lead, ocorridaEm } = fact
    if (fact.acontecimento === "submissao_site") return
    if (fact.acontecimento === "criacao_lead" && fact.caminho !== "meta_lead_ads") return
    const connections = await Connections.find(
        { companyId, inicio: { $lte: ocorridaEm }, modo: { $ne: "pausado" }, "etapas.eventoId": { $in: fact.eventos.map((e) => String(e.definitionId)) } },
        null,
        { session },
    ).lean<LeadConnection[]>()
    if (!connections.length) return
    const specific = fact.acontecimento === "criacao_lead" && fact.referencia?.startsWith("meta-lead:") ? fact.referencia.slice(10) : null
    const receipts = await MarketingMetaReceipt.find(
        {
            companyId,
            leadId: fact.acontecimento === "criacao_lead" && !specific ? lead._id : { $in: [lead._id, ...(lead.leadsAbsorvidos ?? [])] },
            ...(specific ? { _id: specific } : { criado: true }),
        },
        "pageId formId testeExterno",
        { session },
    ).lean()
    if (!receipts.length) return
    const forms = await MarketingMetaForm.find({ companyId, $or: receipts.map(({ pageId, formId }) => ({ pageId, formId })) }, "pageId formId", { session }).lean()
    for (const connection of connections) {
        const ordem = stageIndex(connection, fact)
        const stage = connection.etapas[ordem]
        const modo = modeFor(connection, ocorridaEm)
        if (!stage || !modo) continue
        const matches = receipts.filter((r) => forms.some((f) => f.pageId === r.pageId && f.formId === r.formId && connection.formularios.includes(String(f._id))))
        if (!matches.length || (connection.modo === "transmissao" && matches.some((r) => r.testeExterno))) continue
        const formularioMeta = {
            configuracao: connection.configuracao,
            ordem,
            etapa: stage.nome,
            datasetId: connection.datasetId,
            nome: connection.nome,
            receiptId: matches.length === 1 ? matches[0]!._id : null,
        }
        await MarketingConversionDelivery.create(
            [
                {
                    companyId,
                    conversionId,
                    revisao,
                    canal: CHANNEL,
                    conexaoId: connection._id,
                    formularioMeta,
                    destino: destinationKey(destination(connection, stage.nome)),
                    modo,
                    situacao: "pendente",
                    criadaEm: now,
                    marketing: newMarker(now),
                },
            ],
            { session },
        )
    }
}
