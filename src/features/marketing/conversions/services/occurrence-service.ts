import { Types, type ClientSession } from "mongoose"
import type { ILead } from "@/lib/db/models/Lead"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { MarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingConversionRevision } from "@/lib/db/models/MarketingConversionRevision"
import type { IMarketingEventVersion } from "@/lib/db/models/MarketingEventVersion"
import { enqueueGoogleDeliveries } from "../../google-ads/services/enqueue"
import { isExpired, newExpiry, type RetentionPolicy } from "../../utils/expiration"
import type { ConversionFact, DeliveryStatus, RevisionReason } from "../constants"
import { destinationKey, LOCAL_DESTINATION } from "../destination-contract"
import { enqueueStages } from "../destinations/meta-conversion-leads/enqueue"
import { enqueueMetaWebDeliveries, reconcileMetaWebDeliveries } from "../destinations/meta-web/enqueue"
import { enqueueMetaDeliveries } from "../destinations/meta-whatsapp/enqueue"
import { newMarker } from "../marker"
import { occurrenceIdentity } from "../utils/occurrence-identity"

/** Ocorrências comerciais: registro único por identidade e correções em revisões. Sempre dentro da transação do fato. */

export interface OccurrenceContext {
    policy: RetentionPolicy
    now: Date
    session?: ClientSession
}

export interface FactInput {
    companyId: Types.ObjectId
    lead: Pick<ILead, "_id" | "leadsAbsorvidos">
    acontecimento: ConversionFact
    referencia: string | null
    ocorridaEm: Date
    caminho: string
    versoes: readonly IMarketingEventVersion[]
    appointmentId?: Types.ObjectId | null
    submissaoId?: Types.ObjectId | null
    previstaPara?: Date | null
    quoteId?: Types.ObjectId | null
    valor?: number | null
    moeda?: string | null
}

/** `ignorada` = o fato já nasceu fora do prazo de retenção. */
export type FactOutcome = "registrada" | "duplicada" | "ignorada"

export async function findOccurrence(companyId: Types.ObjectId, identidade: string, session?: ClientSession): Promise<IMarketingConversion | null> {
    return (await MarketingConversion.findOne({ companyId, identidade }, null, { session }).lean()) as IMarketingConversion | null
}

const eventRefs = (versoes: readonly IMarketingEventVersion[]) => versoes.map(({ definitionId, versao, nome }) => ({ definitionId, versao, nome }))

export async function registerOccurrence(fact: FactInput, { policy, now, session }: OccurrenceContext, restoreReason: RevisionReason = "reconversao"): Promise<FactOutcome> {
    const { companyId, lead } = fact
    const identidade = occurrenceIdentity({ acontecimento: fact.acontecimento, leadId: lead._id, referencia: fact.referencia, appointmentId: fact.appointmentId, submissaoId: fact.submissaoId })
    const current = await findOccurrence(companyId, identidade, session)
    if (current?.vigente) return "duplicada"
    const expiry = newExpiry(policy, "retencaoJornada", fact.ocorridaEm)
    if (isExpired(policy, "retencaoJornada", expiry, now)) return "ignorada"

    const revisao = (current?.revisao ?? 0) + 1
    const eventos = eventRefs(fact.versoes)
    const comercial = { quoteId: fact.quoteId ?? null, valor: fact.valor ?? null, moeda: fact.moeda ?? null }
    const state = {
        ...comercial,
        eventos,
        referencia: fact.referencia,
        leadId: lead._id,
        caminho: fact.caminho,
        ocorridaEm: fact.ocorridaEm,
        previstaPara: fact.previstaPara ?? null,
        vigente: true,
        revisao,
        situacao: "pendente" as const,
        impedimentos: [],
        contactId: null,
        interacaoId: null,
        autorizacoes: [],
        politicaVersao: expiry.versao,
        venceEm: expiry.venceEm,
    }
    const conversionId = current?._id ?? new Types.ObjectId()
    if (current) await applyRevision(current, state, session)
    else await MarketingConversion.create([{ _id: conversionId, companyId, identidade, acontecimento: fact.acontecimento, leadsOriginais: [], appointmentId: fact.appointmentId ?? null, submissaoId: fact.submissaoId ?? null, consolidadaEm: null, registradaEm: now, ...state }], { session })
    await MarketingConversionRevision.create(
        [{ companyId, conversionId, numero: revisao, tipo: current ? "restauracao" : "registro", motivo: current ? restoreReason : "fato", eventos, ...comercial, ajusteExterno: current ? "substituicao" : "nenhum", ocorridaEm: fact.ocorridaEm, registradaEm: now }],
        { session },
    )
    await MarketingConversionDelivery.create(
        [{ companyId, conversionId, revisao, destino: destinationKey(LOCAL_DESTINATION), modo: "simulacao", situacao: "pendente", impedimentos: [], criadaEm: now, concluidaEm: null, marketing: newMarker(now) }],
        { session },
    )
    await enqueueStages({ ...fact, eventos, revisao, conversionId }, now, session)
    if (fact.referencia?.startsWith("meta-lead:") && fact.acontecimento === "criacao_lead") return "registrada"
    await enqueueMetaDeliveries({ companyId, conversionId, revisao, acontecimento: fact.acontecimento, eventos, ocorridaEm: fact.ocorridaEm }, now, session)
    await enqueueMetaWebDeliveries({ companyId, conversionId, revisao, acontecimento: fact.acontecimento, eventos, ocorridaEm: fact.ocorridaEm, leadId: lead._id, submissaoId: fact.submissaoId ?? null }, now, session)
    await enqueueGoogleDeliveries({ companyId, conversionId, revisao, eventoIds: eventos.map((event) => event.definitionId), ocorridaEm: fact.ocorridaEm }, now, session)
    return "registrada"
}

/**
 * O horário real de um envio chegou depois, com a origem: valem os eventos e os destinos daquele instante. Sem a origem
 * nada foi transmitido, então a revisão é a mesma. `versoes` vazia = no horário real nenhum evento valia.
 */
export async function correctOccurrenceTime(current: IMarketingConversion, ocorridaEm: Date, versoes: readonly IMarketingEventVersion[], context: OccurrenceContext): Promise<void> {
    const { now, session } = context
    if (versoes.length === 0) return cancelOccurrence(current, "horario_corrigido", ocorridaEm, context)
    const { _id, companyId, revisao } = current
    const eventos = eventRefs(versoes)
    const keysOf = (items: IMarketingConversion["eventos"]) => items.map((item) => `${String(item.definitionId)}:${item.versao}`).sort().join()
    const changed = keysOf(eventos) !== keysOf(current.eventos)
    await applyRevision(current, { ocorridaEm, eventos, ...(changed ? { situacao: "pendente" as const, impedimentos: [] } : {}) }, session)
    await MarketingConversionRevision.updateOne({ companyId, conversionId: _id, numero: revisao }, { $set: { ocorridaEm, eventos } }, { session })
    // A avaliação local que já rodou foi a dos eventos antigos.
    if (changed) {
        const local = (await MarketingConversionDelivery.findOne({ companyId, conversionId: _id, revisao, destino: destinationKey(LOCAL_DESTINATION), modo: "simulacao" }, "_id", { session }).lean()) as { _id: Types.ObjectId } | null
        if (local) {
            // Continua a numeração das tentativas, que é única por processamento.
            const last = (await MarketingConversionAttempt.findOne({ companyId, deliveryId: local._id }, "numero", { session }).sort({ numero: -1 }).lean()) as { numero: number } | null
            await MarketingConversionDelivery.updateOne({ _id: local._id, companyId }, { $set: { situacao: "pendente", impedimentos: [], concluidaEm: null, marketing: { ...newMarker(now), tentativas: last?.numero ?? 0 } } }, { session })
        }
    }
    await reconcileMetaWebDeliveries({ companyId, conversionId: _id, revisao, acontecimento: current.acontecimento, eventos, ocorridaEm, leadId: current.leadId, submissaoId: current.submissaoId }, now, session)
}

/** O fato deixou de valer: a ocorrência fica no histórico como cancelada. */
export async function cancelOccurrence(current: IMarketingConversion, motivo: RevisionReason, ocorridaEm: Date, { now, session }: OccurrenceContext): Promise<void> {
    const numero = current.revisao + 1
    await applyRevision(current, { vigente: false, revisao: numero, situacao: "cancelado", impedimentos: [] }, session)
    await MarketingConversionRevision.create(
        [{ companyId: current.companyId, conversionId: current._id, numero, tipo: "cancelamento", motivo, eventos: current.eventos, quoteId: current.quoteId, valor: null, moeda: null, ajusteExterno: "cancelamento", ocorridaEm, registradaEm: now }],
        { session },
    )
    await closePendingDeliveries(current.companyId, [current._id], "cancelado", now, session)
}

async function applyRevision(current: IMarketingConversion, $set: Partial<IMarketingConversion>, session?: ClientSession): Promise<void> {
    const result = await MarketingConversion.updateOne({ _id: current._id, companyId: current.companyId, revisao: current.revisao }, { $set }, { session })
    if (result.matchedCount === 0) throw new Error("Ocorrência alterada durante a correção")
}

/** Encerra o que ainda não rodou; quem estiver no meio perde a reserva. */
export async function closePendingDeliveries(companyId: Types.ObjectId, conversionIds: readonly Types.ObjectId[], situacao: DeliveryStatus, now: Date, session?: ClientSession): Promise<void> {
    if (conversionIds.length === 0) return
    await MarketingConversionDelivery.updateMany(
        { companyId, conversionId: { $in: [...conversionIds] }, "marketing.estado": "pendente" },
        { $set: { situacao, concluidaEm: now, "marketing.estado": "feito", "marketing.token": null, "marketing.reservadaAte": null } },
        { session },
    )
}
