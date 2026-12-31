import type { Model } from "mongoose"
import { dbConnect } from "@/lib/db"
import { inTransaction } from "@/lib/db/transaction"
import { Appointment } from "@/lib/db/models/Appointment"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { LeadEvent } from "@/lib/db/models/LeadEvent"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { MarketingEventVersion } from "@/lib/db/models/MarketingEventVersion"
import { observeConversionAttempt, observeDuplicatedFact } from "@/lib/analytics/metrics"
import { logger, loggerFor } from "@/lib/logger"
import { publishLeadOrigin, publishMarketingUpdated } from "../../services/events"
import { getRetentionPolicy } from "../../services/policy-service"
import { PROCESSING } from "../constants"
import { destinationKey, LOCAL_DESTINATION } from "../destination-contract"
import { observeStageAttempt } from "@/lib/analytics/metrics"
import { processStage, recoverStages } from "../destinations/meta-conversion-leads/delivery-service"
import { metaQueues } from "./meta-queues"
import { markInterruptedWebDispatches, processMetaWebDelivery } from "../destinations/meta-web/delivery-service"
import { markInterruptedDispatches, processMetaDelivery } from "../destinations/meta-whatsapp/delivery-service"
import { flushActivationAudits } from "./activation-audit"
import { processAppointment } from "./appointment-facts"
import { marketingAvailability } from "./availability"
import { recordAttempt, simulateDelivery } from "./conversion-simulator"
import { hasEarlierPending, processLeadEvent, type FactsContext, type FactsResult } from "./lead-facts"
import { countEvaluation } from "./meta-fact"
import { processSubmissionFact } from "./submission-facts"
import { claimNext, LostReservation, postpone, QUEUE_WRITE, registerFailure, type QueueItem } from "./queue"

/**
 * Rotina `marketing-conversoes` (ZC-95): lê os fatos deixados nos registros de origem, reconhece as ocorrências e avalia
 * cada uma localmente e nos destinos externos (ZC-100). Todo o estado fica no banco: uma parada em qualquer ponto é retomada sem duplicar. A falha de um
 * item não interrompe os outros.
 */

type Step = "feito" | "adiado"
interface Tally {
    concluidos: number
    adiados: number
    falhas: number
}

async function publishSafely(lead: ILead): Promise<void> {
    await publishLeadOrigin(lead).catch((error: unknown) => loggerFor({ companyId: String(lead.companyId), module: "marketing" }).warn({ err: error }, "[marketing] Aviso de conversão não publicado"))
}

type FailureHandler<T> = (item: T, token: string) => Promise<{ definitiva: boolean }>

/** Esvazia uma fila até o limite da rodada. */
async function drain<T extends QueueItem>(model: Model<T>, dueAt: Date, deadline: number, handle: (item: T, token: string) => Promise<Step>, fail: FailureHandler<T> = (item, token) => registerFailure(model, item, token, new Date()), where: object = {}): Promise<Tally> {
    const tally: Tally = { concluidos: 0, adiados: 0, falhas: 0 }
    for (let count = 0; count < PROCESSING.lote && Date.now() < deadline; count += 1) {
        const claimed = await claimNext(model, dueAt, where)
        if (!claimed) break
        const { item, token } = claimed
        try {
            tally[(await handle(item, token)) === "feito" ? "concluidos" : "adiados"] += 1
        } catch (error) {
            // Outra execução assumiu o item (ou ele mudou): ela conclui.
            if (error instanceof LostReservation) continue
            tally.falhas += 1
            const log = loggerFor({ companyId: String(item.companyId), module: "marketing" })
            // Sem conseguir registrar a falha, o item segue pendente e volta quando a reserva vencer.
            const failure = await fail(item, token).catch((failError: unknown) => {
                if (!(failError instanceof LostReservation)) log.error({ err: failError, itemId: String(item._id) }, "[marketing] Falha de conversão não registrada")
                return null
            })
            const definitiva = failure?.definitiva ?? false
            log[definitiva ? "error" : "warn"]({ err: error, itemId: String(item._id), definitiva }, "[marketing] Falha ao processar uma conversão")
        }
    }
    return tally
}

async function settleFacts(run: Promise<FactsResult>): Promise<Step> {
    const { lead, outcomes } = await run
    for (const { resultado } of outcomes) if (resultado === "duplicada") observeDuplicatedFact()
    if (lead) await publishSafely(lead)
    return "feito"
}

const factsContext = async (item: QueueItem): Promise<FactsContext> => {
    const now = new Date()
    const [availability, policy] = await Promise.all([marketingAvailability(String(item.companyId), now), getRetentionPolicy()])
    return { availability, policy, now }
}

/** Empresa que nunca configurou um evento não tem o que reconhecer nem corrigir: os fatos dela saem da fila de uma vez. */
async function skipUnconfigured(startedAt: Date): Promise<void> {
    const configured = await MarketingEventVersion.distinct("companyId")
    const where = { "marketing.estado": "pendente", "marketing.proximaEm": { $lte: startedAt }, companyId: { $nin: configured } } as const
    const $set = { "marketing.estado": "feito", "marketing.token": null, "marketing.reservadaAte": null }
    await LeadEvent.updateMany(where, { $set })
    await MarketingSubmission.updateMany(where, { $set })
    await Appointment.updateMany(where, { $set: { ...$set, "marketing.fatos": [] } }, QUEUE_WRITE)
}

async function evaluate(delivery: IMarketingConversionDelivery, token: string): Promise<Step> {
    const started = performance.now()
    const context = await factsContext(delivery)
    const { outcome, lead, ocorridaEm } = await simulateDelivery(delivery, token, context)
    if (outcome.tipo === "aguardar") {
        await postpone(MarketingConversionDelivery, delivery, token, context.now)
        return "adiado"
    }
    if (outcome.tipo === "concluido" && ocorridaEm) {
        observeConversionAttempt(outcome.situacao)
        await countEvaluation(delivery.companyId, delivery.conversionId, outcome.situacao, ocorridaEm, (performance.now() - started) / 1000)
        if (lead) await publishSafely(lead)
    }
    return "feito"
}

/** Fila, tentativa e situação visível mudam juntas: uma parada no meio deixa o item pendente, para ser retomado. */
async function evaluationFailed(delivery: IMarketingConversionDelivery, token: string): Promise<{ definitiva: boolean }> {
    const now = new Date()
    const policy = await getRetentionPolicy()
    const { companyId, conversionId, revisao } = delivery
    const { definitiva, failed } = await inTransaction(async (session) => {
        const { definitiva } = await registerFailure(MarketingConversionDelivery, delivery, token, now, session)
        await recordAttempt(delivery, definitiva ? "falha" : "pendente", policy, now, session)
        if (!definitiva) return { definitiva, failed: null }
        await MarketingConversionDelivery.updateOne({ _id: delivery._id, companyId }, { $set: { situacao: "falha", concluidaEm: now } }, { session })
        const failed = (await MarketingConversion.findOneAndUpdate({ _id: conversionId, companyId, revisao, vigente: true }, { $set: { situacao: "falha" } }, { session }).lean()) as Pick<IMarketingConversion, "leadId" | "ocorridaEm"> | null
        return { definitiva, failed }
    })
    observeConversionAttempt("falha")
    if (failed) {
        await countEvaluation(companyId, conversionId, "falha", failed.ocorridaEm, 0)
        const lead = (await Lead.findOne({ _id: failed.leadId, companyId }).lean()) as ILead | null
        if (lead) await publishSafely(lead)
    }
    return { definitiva }
}

const deliverToMeta = (process: typeof processMetaDelivery) => async (delivery: IMarketingConversionDelivery, token: string): Promise<Step> => {
    const { passo, lead, atencao } = await process(delivery, token, await factsContext(delivery))
    if (lead) await publishSafely(lead)
    if (atencao) await publishMarketingUpdated(String(delivery.companyId)).catch(() => undefined)
    return passo
}

/** Falha antes da chamada à plataforma. A situação da ocorrência continua sendo a da avaliação local. */
async function deliveryFailed(delivery: IMarketingConversionDelivery, token: string): Promise<{ definitiva: boolean }> {
    const now = new Date()
    const policy = await getRetentionPolicy()
    const result = await inTransaction(async (session) => {
        const { definitiva } = await registerFailure(MarketingConversionDelivery, delivery, token, now, session)
        await recordAttempt(delivery, definitiva ? "falha" : "pendente", policy, now, session)
        if (definitiva) await MarketingConversionDelivery.updateOne({ _id: delivery._id, companyId: delivery.companyId }, { $set: { situacao: "falha", concluidaEm: now } }, { session })
        return { definitiva }
    })
    if (delivery.formularioMeta) observeStageAttempt(delivery.modo, "falha")
    return result
}

async function run(startedAt: Date): Promise<string> {
    await dbConnect()
    const deadline = Date.now() + PROCESSING.orcamentoMs
    await flushActivationAudits()
    await skipUnconfigured(startedAt)
    const leads = await drain(LeadEvent, startedAt, deadline, async (event, token) => {
        if (await hasEarlierPending(event)) {
            await postpone(LeadEvent, event, token, new Date())
            return "adiado"
        }
        return settleFacts(processLeadEvent(event, token, await factsContext(event)))
    })
    const appointments = await drain(Appointment, startedAt, deadline, async (appointment, token) => settleFacts(processAppointment(appointment, token, await factsContext(appointment))))
    const submissions = await drain(MarketingSubmission, startedAt, deadline, async (submission, token) => settleFacts(processSubmissionFact(submission, token, await factsContext(submission))))
    // As ocorrências registradas acima já entram nesta mesma rodada. A avaliação local vem antes e não depende da Meta. O Google Ads tem a própria rotina.
    const deliveries = await drain(MarketingConversionDelivery, new Date(), deadline, evaluate, evaluationFailed, { destino: destinationKey(LOCAL_DESTINATION), modo: "simulacao" })
    const policy = await getRetentionPolicy()
    await markInterruptedDispatches(policy)
    await markInterruptedWebDispatches(policy)
    await recoverStages(policy)
    const meta = await drain(MarketingConversionDelivery, new Date(), Date.now() + PROCESSING.orcamentoMs, deliverToMeta(processMetaDelivery), deliveryFailed, metaQueues.whatsapp)
    const web = await drain(MarketingConversionDelivery, new Date(), Date.now() + PROCESSING.orcamentoMs, deliverToMeta(processMetaWebDelivery), deliveryFailed, metaQueues.web)
    const stages = await drain(MarketingConversionDelivery, new Date(), Date.now() + PROCESSING.orcamentoMs, deliverToMeta(processStage), deliveryFailed, metaQueues.forms)
    const falhas = leads.falhas + appointments.falhas + submissions.falhas + deliveries.falhas + meta.falhas + web.falhas + stages.falhas
    const total = { fatos: leads.concluidos + appointments.concluidos + submissions.concluidos, avaliadas: deliveries.concluidos, meta: meta.concluidos, metaWeb: web.concluidos, formularios: stages.concluidos, adiadas: leads.adiados + appointments.adiados + submissions.adiados + deliveries.adiados + meta.adiados + web.adiados + stages.adiados, falhas }
    if (total.fatos + total.avaliadas + total.meta + total.metaWeb + total.formularios + falhas > 0) logger.info(total, "[marketing] Conversões processadas")
    return `Fatos lidos: ${total.fatos}; conversões avaliadas (simulação): ${total.avaliadas}; Meta Ads — WhatsApp: ${total.meta}; Meta Ads: ${total.metaWeb}; Formulários da Meta: ${total.formularios}; aguardando: ${total.adiadas}; falhas: ${falhas}`
}

let running: Promise<string> | null = null

/** Uma execução por vez no processo; entre processos valem a reserva da rotina e a de cada item. */
export function runConversionsRoutine(startedAt = new Date()): Promise<string> {
    running ??= run(startedAt).finally(() => {
        running = null
    })
    return running
}
