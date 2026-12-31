import {measureRecovery} from "../../../dashboard/recovery-metrics"
import { randomUUID } from "crypto"
import type { ClientSession, Model, Types } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import type { ILead } from "@/lib/db/models/Lead"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingMetaDispatch, type IMarketingMetaDispatch } from "@/lib/db/models/MarketingMetaDispatch"
import { MarketingSettings } from "@/lib/db/models/MarketingSettings"
import { getRetentionPolicy } from "../../../services/policy-service"
import type { RetentionPolicy } from "../../../utils/expiration"
import type { DeliveryStatus, Impediment } from "../../constants"
import { destinationKey, type DeliveryRequest, type DeliverySnapshot, type DestinationConnector, type DestinationOutcome, type DestinationRef } from "../../destination-contract"
import { marketingAvailability } from "../../services/availability"
import { recordAttempt } from "../../services/conversion-simulator"
import { executionOf, type DeliveryContext, type DeliveryEvaluation } from "../../services/delivery-request"
import { beginDispatch, settleDispatch } from "../../services/meta-dispatch"
import { DEPARTURE_START_MS, endDeparture, NOT_IN_COURSE, registerDeparture } from "../../services/meta-departure"
import { finish, LostReservation, readHeld, registerFailure, updateHeld } from "../../services/queue"
import type { PixelKeyState } from "../meta-web/constants"
import { ATTENTION_CODES, DISPATCH_STALE_MS, SEND_REASONS, type AttentionCode, type DispatchState, type SendReason } from "./constants"

/**
 * Processa um item dos conectores da Meta (ZC-100 e ZC-99); cada canal entra por `MetaChannel`. A intenção de envio é gravada numa transação, junto da avaliação e da
 * reserva do envio lógico; a chamada sai depois dela, e o resultado entra em outra. Parar no meio deixa a reserva como
 * "transmitindo", que vira resultado incerto: nunca um segundo envio.
 */

export type MetaStep = { passo: "feito" | "adiado"; lead: ILead | null; atencao: boolean }
type MetaDelivery = IMarketingConversionDelivery
type Context = Omit<DeliveryContext, "session">
export type MetaTarget = MetaDelivery & { modo: "simulacao" | "transmissao" }

/** O que o motor precisa saber de um caso; o resto é do canal. */
export interface MetaCaseBase {
    conversion: IMarketingConversion
    lead: ILead | null
    connection: { _id: Types.ObjectId; revisao: number } | null
    evaluation: DeliveryEvaluation
    snapshot: DeliverySnapshot
    /** Só na Meta Ads: guardada no processamento, porque o vínculo e o site podem mudar depois. */
    chavePixel?: PixelKeyState | null
}

/** Clique, sinais e credencial não passam pelo contrato: vêm do último caso lido no servidor. */
export interface Holder<Case> {
    current: Case
}

export interface MetaTelemetry {
    tentativa: (modo: MetaDelivery["modo"], situacao: DeliveryStatus) => void
    impedimentos: (impedimentos: readonly Impediment[]) => void
    http: (resultado: "aceito" | "incerto" | "falha") => void
    conclusao: (companyId: Types.ObjectId, conversionId: Types.ObjectId, situacao: DeliveryStatus, ocorridaEm: Date, seconds: number | null) => Promise<void>
    aceite: (companyId: Types.ObjectId, conversionId: Types.ObjectId) => Promise<void>
}

export interface MetaChannel<Case extends MetaCaseBase> {
    canal: string
    /** Coleção dos vínculos: todas têm `revisao`, `modo`, `atencao` e `usadaEm`. */
    vinculos: Model<never>
    carregar: (delivery: MetaTarget, context: DeliveryContext) => Promise<Case | null>
    /** Destino que o vínculo dá hoje ao evento deste processamento. */
    destino: (item: Case, delivery: MetaDelivery) => DestinationRef
    simular: (holder: Holder<Case>, delivery: MetaDelivery) => DestinationConnector<"simulacao">
    transmitir: (holder: Holder<Case>, delivery: MetaDelivery, onHttp: (sent: DestinationOutcome<"transmissao">) => void, beforeSend: () => Promise<void>) => DestinationConnector<"transmissao">
    telemetria: MetaTelemetry
}

export interface MetaDeliveryEngine {
    processar: (claimed: MetaDelivery, token: string, context: Context) => Promise<MetaStep>
    marcarInterrompidos: (policy: RetentionPolicy, now?: Date) => Promise<number>
}

type Prepared<Case> = { tipo: "encerrado"; step: MetaStep; situacao: DeliveryStatus | null; impedimentos: Impediment[]; ocorridaEm: Date | null } | { tipo: "enviar"; item: Case; dispatchToken: string }

const HOUR_MS = 3_600_000
const numberOf = (delivery: MetaDelivery) => (delivery.marketing.tentativas ?? 0) + 1
const done = (lead: ILead | null, atencao = false): MetaStep => ({ passo: "feito", lead, atencao })

const requestOf = async (delivery: MetaDelivery, item: MetaCaseBase, context: DeliveryContext, revalidar: DeliveryRequest["revalidar"]): Promise<DeliveryRequest> => ({ ...item.snapshot, execucao: await executionOf(delivery, context), revalidar })

/** Encerra sem envio. O número da tentativa fica na fila para um reprocessamento continuar a contagem. */
async function close(delivery: MetaDelivery, token: string, situacao: DeliveryStatus, impedimentos: Impediment[], { policy, now, session }: DeliveryContext): Promise<void> {
    await recordAttempt(delivery, situacao, policy, now, session)
    await finish(MarketingConversionDelivery, delivery, token, { $set: { situacao, impedimentos, motivo: null, concluidaEm: now, "marketing.tentativas": numberOf(delivery) } }, session)
}

/** A comprovação ou o fim do prazo acordam o item. */
async function park(delivery: MetaDelivery, token: string, impedimentos: Impediment[], until: Date, session?: ClientSession): Promise<void> {
    await updateHeld(MarketingConversionDelivery, delivery, token, { situacao: "aguardando", impedimentos, "marketing.proximaEm": until, "marketing.token": null, "marketing.reservadaAte": null }, session)
}

function prepare<Case extends MetaCaseBase>(channel: MetaChannel<Case>, claimed: MetaDelivery, token: string, context: Context): Promise<Prepared<Case>> {
    return inTransaction(async (session): Promise<Prepared<Case>> => {
        const scoped = { ...context, session }
        const delivery = await readHeld(MarketingConversionDelivery, claimed, token, session)
        const modo = delivery.modo === "transmissao" ? "transmissao" : "simulacao"
        const ended = (situacao: DeliveryStatus | null, impedimentos: Impediment[] = [], item: Case | null = null, passo: MetaStep["passo"] = "feito"): Prepared<Case> => ({
            tipo: "encerrado",
            step: { passo, lead: situacao ? (item?.lead ?? null) : null, atencao: false },
            situacao,
            impedimentos,
            ocorridaEm: item?.conversion.ocorridaEm ?? null,
        })
        const item = await channel.carregar({ ...delivery, modo }, scoped)
        if (!item) {
            await finish(MarketingConversionDelivery, delivery, token, { $set: { situacao: "substituido", concluidaEm: context.now } }, session)
            return ended(null)
        }
        const soon = new Date(context.now.getTime() + 60_000)
        if (item.evaluation.signals.origemPendente) {
            await updateHeld(MarketingConversionDelivery, delivery, token, { "marketing.proximaEm": soon, "marketing.token": null, "marketing.reservadaAte": null }, session)
            return ended(null, [], null, "adiado")
        }
        // Vínculo removido ou apontado para outro conjunto de dados depois do fato: não é mais o destino dele.
        if (!item.connection || destinationKey(channel.destino(item, delivery)) !== delivery.destino) {
            await close(delivery, token, "bloqueado", ["vinculo_atencao"], scoped)
            return ended("bloqueado", ["vinculo_atencao"], item)
        }
        const outcome = await channel.simular({ current: item }, delivery).processar(await requestOf(delivery, item, scoped, async () => item.snapshot))
        if (item.chavePixel !== undefined) await updateHeld(MarketingConversionDelivery, delivery, token, { chavePixel: item.chavePixel }, session)
        if (outcome.tipo === "suspenso" && outcome.situacao === "aguardando") {
            await park(delivery, token, outcome.impedimentos, item.snapshot.avaliacao.prazo.limiteEm!, session)
            return ended("aguardando", outcome.impedimentos, item)
        }
        if (outcome.tipo !== "concluido" && outcome.tipo !== "suspenso") throw new Error("Avaliação sem conclusão")
        if (modo === "simulacao" || outcome.situacao !== "simulado") {
            await close(delivery, token, outcome.situacao, outcome.impedimentos, scoped)
            return ended(outcome.situacao, outcome.impedimentos, item)
        }
        return reserve(channel, delivery, token, item, scoped, ended)
    })
}

async function reserve<Case extends MetaCaseBase>(channel: MetaChannel<Case>, delivery: MetaDelivery, token: string, item: Case, context: DeliveryContext, ended: (situacao: DeliveryStatus | null, impedimentos?: Impediment[], item?: Case | null, passo?: MetaStep["passo"]) => Prepared<Case>): Promise<Prepared<Case>> {
    const { now, session } = context
    const { companyId } = delivery
    const dispatchToken = randomUUID()
    const started = await beginDispatch({ companyId, conversionId: delivery.conversionId, revisao: delivery.revisao, deliveryId: delivery._id, canal: channel.canal, token: dispatchToken, now }, session)
    if (!started.ok && "aguardar" in started) {
        await updateHeld(MarketingConversionDelivery, delivery, token, { "marketing.proximaEm": new Date(now.getTime() + DISPATCH_STALE_MS), "marketing.token": null, "marketing.reservadaAte": null }, session)
        return ended(null, [], null, "adiado")
    }
    if (!started.ok) {
        await close(delivery, token, "bloqueado", [started.impedimento], context)
        return ended("bloqueado", [started.impedimento], item)
    }
    await holdAuthorization(channel.vinculos, companyId, item, session)
    return { tipo: "enviar", item, dispatchToken }
}

/**
 * Confere e escreve no que autoriza o envio: a revogação, a pausa, a edição e o desligamento disputam com esta transação, e
 * só um dos lados conclui. Vale ao reservar e de novo na saída, logo antes do POST.
 */
async function holdAuthorization(vinculos: Model<never>, companyId: Types.ObjectId, item: MetaCaseBase, session?: ClientSession): Promise<void> {
    for (const { _id } of item.evaluation.autorizacoes) {
        const locked = await MarketingConsent.updateOne({ _id, companyId, estado: "autorizada", conflitoEm: null }, { $inc: { usos: 1 } }, { session })
        if (locked.matchedCount === 0) throw new Error("Autorização encerrada antes do envio")
    }
    const enabled = await MarketingSettings.updateOne({ companyId, ativo: true, finalidades: "compartilhamento" }, { $inc: { usos: 1 } }, { session })
    if (enabled.matchedCount === 0) throw new Error("Compartilhamento desligado antes do envio")
    const connection = item.connection!
    const held = await vinculos.updateOne({ _id: connection._id, companyId, revisao: connection.revisao, modo: "transmissao", atencao: null } as never, { $set: { usadaEm: new Date() } } as never, { session })
    if (held.matchedCount === 0) throw new Error("Vínculo alterado antes do envio")
}

/**
 * A última gravação antes do POST. Sem a autorização ou a reserva da entrega, nada sai e não fica horário de envio. Daqui
 * até o fim da chamada, quem pausar, desligar ou revogar espera esta chamada.
 */
async function authorizeSend(vinculos: Model<never>, delivery: MetaDelivery, token: string, dispatchToken: string, item: MetaCaseBase): Promise<void> {
    const started = performance.now()
    await inTransaction(async (session) => {
        await holdAuthorization(vinculos, delivery.companyId, item, session)
        await updateHeld(MarketingConversionDelivery, delivery, token, { transmitidaEm: new Date(), revisaoMetaEnviada: item.connection!.revisao, ...(item.chavePixel === undefined ? {} : { chavePixel: item.chavePixel }) }, session)
        await registerDeparture({ companyId: delivery.companyId, token: dispatchToken, conexaoId: item.connection!._id, consentIds: item.evaluation.autorizacoes.map(({ _id }) => _id) }, session)
    })
    // A confirmação do banco demorou: a espera de quem pausou pode acabar antes desta chamada, então ela não sai.
    if (performance.now() - started < DEPARTURE_START_MS) return
    await updateHeld(MarketingConversionDelivery, delivery, token, { transmitidaEm: delivery.transmitidaEm ?? null, revisaoMetaEnviada: delivery.revisaoMetaEnviada ?? null })
    throw new Error("Autorização de saída vencida antes do envio")
}

const reasonOf = (motivo: string): SendReason | null => SEND_REASONS.find((item) => item === motivo) ?? null
const attentionOf = (motivo: string): AttentionCode | null => ATTENTION_CODES.find((item) => item === motivo) ?? null

interface Settlement {
    situacao: DeliveryStatus
    impedimentos: Impediment[]
    motivo: SendReason | null
    dispatch: Exclude<DispatchState, "transmitindo">
    /** O vínculo usado nesta chamada passou a requerer atenção. */
    atencao?: boolean
}

export function settlementOf(outcome: DestinationOutcome<"transmissao">): Settlement {
    if (outcome.tipo === "incerto") return { situacao: "incerto", impedimentos: ["resultado_incerto"], motivo: reasonOf(outcome.motivo), dispatch: "incerta" }
    if (outcome.tipo === "falha") return { situacao: outcome.motivo === "substituida" ? "substituido" : "falha", impedimentos: [], motivo: reasonOf(outcome.motivo), dispatch: "livre" }
    if (outcome.tipo === "aguardar") return { situacao: "pendente", impedimentos: [], motivo: null, dispatch: "livre" }
    return { situacao: outcome.situacao, impedimentos: outcome.impedimentos, motivo: reasonOf(outcome.tipo === "concluido" ? (outcome.motivo ?? "") : ""), dispatch: outcome.situacao === "aceito" ? "aceita" : "livre" }
}

/** O envio já aconteceu: o resultado é gravado mesmo se a ocorrência mudou nesse meio-tempo. Dado eliminado não volta. */
function settle(vinculos: Model<never>, delivery: MetaDelivery, token: string, dispatchToken: string, outcome: DestinationOutcome<"transmissao">, policy: RetentionPolicy, vinculoRevisao: number): Promise<Settlement | null> {
    const now = new Date()
    const { companyId } = delivery
    return inTransaction(async (session) => {
        const result = settlementOf(outcome)
        if (!(await settleDispatch(companyId, dispatchToken, result.dispatch, now, session))) return null
        if (outcome.tipo === "falha" && !outcome.definitiva) {
            const { definitiva } = await registerFailure(MarketingConversionDelivery, delivery, token, now, session)
            const situacao = definitiva ? ("falha" as const) : ("pendente" as const)
            await recordAttempt(delivery, situacao, policy, now, session, result.motivo)
            await MarketingConversionDelivery.updateOne(
                { _id: delivery._id, companyId },
                { $set: { situacao, motivo: result.motivo, ...(definitiva ? { concluidaEm: now } : {}) }, ...(outcome.esperarMs ? { $max: { "marketing.proximaEm": new Date(now.getTime() + Math.min(outcome.esperarMs, 24 * HOUR_MS)) } } : {}) },
                { session },
            )
            return { ...result, situacao }
        }
        await recordAttempt(delivery, result.situacao, policy, now, session, result.motivo)
        await MarketingConversionDelivery.updateOne(
            { _id: delivery._id, companyId },
            { $set: { situacao: result.situacao, impedimentos: result.impedimentos, motivo: result.motivo, concluidaEm: now, "marketing.estado": "feito", "marketing.token": null, "marketing.reservadaAte": null, "marketing.tentativas": numberOf(delivery) } },
            { session },
        )
        const attention = outcome.tipo === "falha" ? attentionOf(outcome.motivo) : null
        if (!attention) return result
        // A recusa é da credencial desta revisão: um vínculo já reconectado ou alterado não tem nada com ela.
        const marked = await vinculos.updateOne({ _id: delivery.conexaoId, companyId, revisao: vinculoRevisao } as never, { $set: { atencao: { codigo: attention, em: now } }, $inc: { revisao: 1 } } as never, { session })
        return { ...result, atencao: marked.matchedCount === 1 }
    })
}

/** O fim de uma transmissão, com ou sem envio. */
const CONCLUDED: readonly DeliveryStatus[] = ["aceito", "bloqueado", "expirado", "falha", "incerto"]

/** Cada resultado conta uma vez como fato, na primeira conclusão, e uma vez como aceito, seja qual for o vínculo ou a tentativa. */
async function observe({ telemetria }: Pick<MetaChannel<never>, "telemetria">, delivery: MetaDelivery, situacao: DeliveryStatus, impedimentos: readonly Impediment[], ocorridaEm: Date, seconds: number | null): Promise<void> {
    telemetria.tentativa(delivery.modo, situacao)
    telemetria.impedimentos(impedimentos)
    if (delivery.modo !== "transmissao" || !CONCLUDED.includes(situacao)) return
    await telemetria.conclusao(delivery.companyId, delivery.conversionId, situacao, ocorridaEm, seconds)
    if (situacao === "aceito") await telemetria.aceite(delivery.companyId, delivery.conversionId)
}

async function processDelivery<Case extends MetaCaseBase>(channel: MetaChannel<Case>, claimed: MetaDelivery, token: string, context: Context): Promise<MetaStep> {
    const started = performance.now()
    const elapsed = () => (performance.now() - started) / 1000
    const prepared = await prepare(channel, claimed, token, context)
    if (prepared.tipo === "encerrado") {
        if (prepared.situacao && prepared.ocorridaEm) await observe(channel, claimed, prepared.situacao, prepared.impedimentos, prepared.ocorridaEm, elapsed())
        return prepared.step
    }
    const { item, dispatchToken } = prepared
    const holder: Holder<Case> = { current: item }
    const revalidar: DeliveryRequest["revalidar"] = async () => {
        // Plano, finalidades e prazos podem ter mudado depois da intenção gravada.
        const now = new Date()
        const [availability, policy] = await Promise.all([marketingAvailability(String(claimed.companyId), now), getRetentionPolicy()])
        const fresh = await channel.carregar({ ...claimed, modo: "transmissao" }, { availability, policy, now })
        if (!fresh) return null
        holder.current = fresh
        // Outra revisão do vínculo é outro destino: a avaliação feita não vale para ele.
        const changed = fresh.connection?.revisao !== item.connection!.revisao
        return changed ? { ...fresh.snapshot, avaliacao: { ...fresh.snapshot.avaliacao, elegivel: false, impedimentos: [...new Set<Impediment>([...fresh.snapshot.avaliacao.impedimentos, "vinculo_atencao"])] } } : fresh.snapshot
    }
    let called = false
    let outcome: DestinationOutcome<"transmissao">
    try {
        const connector = channel.transmitir(
            holder,
            claimed,
            (sent) => {
                called = true
                channel.telemetria.http(sent.tipo === "concluido" ? "aceito" : sent.tipo === "incerto" ? "incerto" : "falha")
            },
            () => authorizeSend(channel.vinculos, claimed, token, dispatchToken, holder.current),
        )
        outcome = await connector.processar(await requestOf(claimed, item, context, revalidar))
    } catch (error) {
        // O cliente da Meta não lança: uma exceção aqui é anterior à chamada.
        if (called) throw error
        await settleDispatch(claimed.companyId, dispatchToken, "livre", new Date())
        throw error
    } finally {
        await endDeparture(claimed.companyId, dispatchToken)
    }
    const saved = await settle(channel.vinculos, claimed, token, dispatchToken, outcome, context.policy, item.connection!.revisao)
    if (!saved) throw new LostReservation()
    if (called) await measureRecovery(claimed, saved.situacao, "resposta_meta")
    await observe(channel, claimed, saved.situacao, saved.impedimentos, item.conversion.ocorridaEm, elapsed())
    return done(item.lead, Boolean(saved.atencao))
}

/** Envio sem resultado gravado depois do limite da chamada: a Meta pode ter recebido. */
async function markInterrupted<Case extends MetaCaseBase>(channel: MetaChannel<Case>, policy: RetentionPolicy, now = new Date()): Promise<number> {
    const rows = (await MarketingMetaDispatch.find({ situacao: "transmitindo", canal: channel.canal, iniciadaEm: { $lte: new Date(now.getTime() - DISPATCH_STALE_MS) }, ...NOT_IN_COURSE }).limit(100).lean()) as IMarketingMetaDispatch[]
    for (const row of rows) {
        const ended = await inTransaction((session) => interrupted(row, policy, now, session))
        if (ended) await observe(channel, ended.delivery, "incerto", ["resultado_incerto"], ended.ocorridaEm, null)
    }
    return rows.length
}

async function interrupted({ companyId, deliveryId, token }: { companyId: Types.ObjectId; deliveryId: Types.ObjectId; token: string }, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<{ delivery: MetaDelivery; ocorridaEm: Date } | null> {
    if (!(await settleDispatch(companyId, token, "incerta", now, session, NOT_IN_COURSE))) return null
    const delivery = (await MarketingConversionDelivery.findOne({ _id: deliveryId, companyId }, null, { session }).lean()) as MetaDelivery | null
    if (!delivery) return null
    await recordAttempt(delivery, "incerto", policy, now, session, "interrompido")
    await MarketingConversionDelivery.updateOne(
        { _id: deliveryId, companyId },
        { $set: { situacao: "incerto", impedimentos: ["resultado_incerto"], motivo: "interrompido", concluidaEm: now, "marketing.estado": "feito", "marketing.token": null, "marketing.reservadaAte": null, "marketing.tentativas": numberOf(delivery) } },
        { session },
    )
    const conversion = (await MarketingConversion.findOne({ _id: delivery.conversionId, companyId }, "ocorridaEm", { session }).lean()) as { ocorridaEm: Date } | null
    return conversion && { delivery, ocorridaEm: conversion.ocorridaEm }
}

export const metaDeliveryEngine = <Case extends MetaCaseBase>(channel: MetaChannel<Case>): MetaDeliveryEngine => ({
    processar: (claimed, token, context) => processDelivery(channel, claimed, token, context),
    marcarInterrompidos: (policy, now) => markInterrupted(channel, policy, now),
})
