import { randomUUID } from "crypto"
import type { ClientSession } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import { MarketingConversionDelivery as Deliveries, type IMarketingConversionDelivery as Delivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingMetaConversionLeadsConnection as Connections } from "@/lib/db/models/MarketingMetaConversionLeadsConnection"
import { MarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingSettings } from "@/lib/db/models/MarketingSettings"
import { MarketingMetaDispatch } from "@/lib/db/models/MarketingMetaDispatch"
import { observeStageAttempt } from "@/lib/analytics/metrics"
import { getRetentionPolicy } from "../../../services/policy-service"
import type { RetentionPolicy } from "../../../utils/expiration"
import { marketingAvailability } from "../../services/availability"
import { recordAttempt } from "../../services/conversion-simulator"
import { executionOf, type DeliveryContext } from "../../services/delivery-request"
import { beginDispatch, settleDispatch } from "../../services/meta-dispatch"
import { registerDeparture, registerTestDeparture, endDeparture, NOT_IN_COURSE, DEPARTURE_START_MS } from "../../services/meta-departure"
import { interrupted, settle } from "../../services/meta-settlement"
import { finish, readHeld, updateHeld, LostReservation } from "../../services/queue"
import type { DeliveryStatus, Impediment } from "../../constants"
import type { DestinationOutcome } from "../../destination-contract"
import { DISPATCH_STALE_MS } from "../meta-whatsapp/constants"
import type { MetaStep } from "../meta-whatsapp/delivery-service"
import { CHANNEL } from "./constants"
import { loadStage, type StageCase } from "./delivery-case"
import { stageConnector } from "./connector"
import { mark } from "./telemetry"
import { validTime } from "./payload"

export async function freshContext(row: Delivery): Promise<DeliveryContext> {
    const now = new Date()
    const [policy, availability] = await Promise.all([getRetentionPolicy(), marketingAvailability(String(row.companyId), now)])
    return { policy, availability, now: new Date() }
}
export async function authorize(row: Delivery, item: StageCase, token: string, claim?: string) {
    const start = performance.now()
    const { companyId, conexaoId } = row
    const context = await freshContext(row)
    await inTransaction(async (session) => {
        const fresh = await loadStage(row, { ...context, session, now: new Date() })
        if (!fresh?.snapshot.avaliacao.elegivel || fresh.connection.revisao !== item.connection.revisao || fresh.identity?.leadgenId !== item.identity?.leadgenId)
            throw new Error("O estágio mudou antes da saída")
        const consentIds = fresh.evaluation.autorizacoes.map((c) => c._id)
        const locked = await MarketingConsent.updateMany(
            { companyId, _id: { $in: consentIds }, estado: "autorizada", conflitoEm: null, validaAte: { $gt: new Date() } },
            { $inc: { usos: 1 } },
            { session },
        )
        if (locked.matchedCount !== 2) throw new Error("Autorizações alteradas")
        const enabled = await MarketingSettings.updateOne({ companyId, ativo: true, finalidades: { $all: ["atribuicao", "compartilhamento"] } }, { $inc: { usos: 1 } }, { session })
        const held = await Connections.updateOne(
            { _id: conexaoId, companyId, revisao: item.connection.revisao, modo: claim ? "transmissao" : { $ne: "transmissao" }, atencao: null },
            { $set: { usadaEm: new Date() } },
            { session },
        )
        if (!enabled.matchedCount || !held.matchedCount) throw new Error("Configuração alterada")
        const departure = { companyId, conexaoId: conexaoId!, token, consentIds }
        if (!claim) {
            const chave = JSON.stringify([fresh.connection.datasetId, fresh.connection.etapas[0]!.nome])
            const test = await MarketingMetaReceipt.updateOne(
                { companyId, _id: fresh.identity!.receipt._id, apagarEm: { $gt: new Date() }, "testesMeta.chave": { $ne: chave } },
                { $set: { testeExterno: true }, $push: { testesMeta: { chave, token, estado: "reservado" } } },
                { session },
            )
            if (!test.matchedCount) throw new Error("Teste indisponível ou já reservado")
            return registerTestDeparture(departure, session)
        }
        await updateHeld(Deliveries, row, claim, { transmitidaEm: new Date() }, session)
        await registerDeparture(departure, session)
    })
    if (performance.now() - start >= DEPARTURE_START_MS || !validTime(item.identity!.geradaEm, item.conversion.ocorridaEm, new Date())) {
        if (claim) await updateHeld(Deliveries, row, claim, { transmitidaEm: row.transmitidaEm ?? null })
        throw new Error("Prazo da autorização de saída vencido")
    }
}
async function close(row: Delivery, claim: string, status: DeliveryStatus, reasons: Impediment[], context: DeliveryContext) {
    const { now, policy, session } = context
    await recordAttempt(row, status, policy, now, session)
    await finish(Deliveries, row, claim, { $set: { situacao: status, impedimentos: reasons, concluidaEm: now, "marketing.tentativas": row.marketing.tentativas + 1 } }, session)
    return { status, reasons }
}
async function prepare(row: Delivery, claim: string, context: DeliveryContext, session?: ClientSession) {
    const current = await readHeld(Deliveries, row, claim, session)
    const scoped = { ...context, session }
    const item = await loadStage(current, scoped)
    if (!item) return { end: await close(row, claim, "substituido", [], scoped), lead: null }
    const { lead, snapshot } = item
    const wait = async () => {
        await updateHeld(
            Deliveries,
            row,
            claim,
            {
                situacao: "aguardando",
                impedimentos: ["estagio_anterior"],
                "marketing.token": null,
                "marketing.reservadaAte": null,
                "marketing.proximaEm": new Date(context.now.getTime() + 60000),
            },
            session,
        )
        return { wait: true, lead: current.situacao === "aguardando" ? null : lead }
    }
    if (!snapshot.avaliacao.prazo.expirado && snapshot.avaliacao.impedimentos[0] === "estagio_anterior") return wait()
    const execucao = await executionOf(row, scoped)
    const simulation = await stageConnector(item, "simulacao", async () => {}).processar({ ...snapshot, execucao, revalidar: async () => snapshot })
    if (simulation.tipo !== "concluido" && simulation.tipo !== "suspenso") throw new Error("Simulação sem conclusão")
    if (row.modo !== "transmissao" || simulation.situacao !== "simulado") return { lead, end: await close(row, claim, simulation.situacao, simulation.impedimentos, scoped) }
    const token = randomUUID()
    const dispatch = await beginDispatch(
        { companyId: row.companyId, conversionId: row.conversionId, revisao: row.revisao, deliveryId: row._id, canal: CHANNEL, token, now: context.now },
        session,
    )
    if (!dispatch.ok) return "aguardar" in dispatch ? wait() : { lead, end: await close(row, claim, "bloqueado", [dispatch.impedimento], scoped) }
    await updateHeld(Deliveries, row, claim, { "formularioMeta.elegivelEm": context.now, "formularioMeta.interactionId": item.identity!.interactionId }, session)
    return { item, token, lead, execucao }
}
export async function processStage(row: Delivery, claim: string, context: DeliveryContext): Promise<MetaStep> {
    const result = await inTransaction((session) => prepare(row, claim, context, session))
    const { companyId, conversionId } = row
    const done: MetaStep = { passo: "feito", lead: result.lead, atencao: false }
    if ("wait" in result) return { ...done, passo: "adiado" }
    if ("end" in result && result.end) {
        observeStageAttempt(row.modo, result.end.status)
        if (row.modo === "transmissao")
            for (const reason of result.end.reasons) {
                const category = {
                    formulario_ausente: "ausente",
                    formulario_invalido: "invalido",
                    formulario_ambiguo: "ambiguo",
                    prazo_vencido: "prazo",
                    formulario_data: "prazo",
                } as const
                if (reason in category) await mark(companyId, conversionId, category[reason as keyof typeof category])
            }
        return done
    }
    if (!("item" in result) || !result.item) throw new LostReservation()
    const { item, token, execucao } = result
    await mark(companyId, conversionId, "elegivel")
    let departing = false
    let outcome: DestinationOutcome<"transmissao">
    try {
        const connector = stageConnector(item, "transmissao", async () => {
            await authorize(row, item, token, claim)
            departing = true
        })
        const sent = await connector.processar({
            ...item.snapshot,
            execucao,
            revalidar: async () => {
                const fresh = await loadStage(row, await freshContext(row))
                if (!fresh) return null
                if (!fresh.snapshot.avaliacao.elegivel) return fresh.snapshot
                if (fresh.connection.revisao !== item.connection.revisao || fresh.identity?.leadgenId !== item.identity?.leadgenId) {
                    fresh.snapshot.avaliacao.elegivel = false
                    fresh.snapshot.avaliacao.impedimentos.push("formulario_configuracao")
                }
                return fresh.snapshot
            },
        })
        if (sent.tipo === "concluido" && sent.modo !== "transmissao") throw new Error("Modo divergente")
        outcome = sent
    } catch (error) {
        if (!departing) {
            await settleDispatch(companyId, token, "livre", new Date())
            throw error
        }
        outcome = { tipo: "incerto", motivo: "sem_confirmacao" }
    } finally {
        await endDeparture(companyId, token)
    }
    const saved = await settle(row, claim, token, outcome, context.policy, item.connection.revisao)
    if (!saved) throw new LostReservation()
    observeStageAttempt(row.modo, saved.situacao)
    await mark(companyId, conversionId, saved.situacao === "aceito" ? "aceito" : "falhou")
    return { ...done, atencao: !!saved.atencao }
}
export async function recoverStages(policy: RetentionPolicy) {
    const now = new Date()
    const stale = await MarketingMetaDispatch.find({ canal: CHANNEL, situacao: "transmitindo", iniciadaEm: { $lte: new Date(Date.now() - DISPATCH_STALE_MS) }, ...NOT_IN_COURSE })
        .limit(100)
        .lean()
    for (const row of stale) {
        const result = await inTransaction((session) => interrupted(row, policy, now, session))
        if (result) {
            observeStageAttempt("transmissao", "incerto")
            await mark(row.companyId, result.delivery.conversionId, "falhou")
        }
    }
}
