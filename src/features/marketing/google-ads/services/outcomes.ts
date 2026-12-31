import {measureRecovery} from "../../dashboard/recovery-metrics"
import type { ClientSession, Types } from "mongoose"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IGoogleDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import { MarketingGoogleRequest, type IMarketingGoogleRequest } from "@/lib/db/models/MarketingGoogleRequest"
import { inTransaction } from "@/lib/db/transaction"
import { observeGoogleAttempt, observeGoogleDelay, observeGoogleFact, observeGoogleProcessing, observeGoogleRecovery, type GoogleFactResult, type GoogleResult } from "@/lib/analytics/metrics"
import { loggerFor } from "@/lib/logger"
import { PROCESSING, type DeliveryStatus, type Impediment } from "../../conversions/constants"
import { recordAttempt } from "../../conversions/services/conversion-simulator"
import { publishLeadOrigin } from "../../services/events"
import type { RetentionPolicy } from "../../utils/expiration"
import { GOOGLE_PROCESSING, MAPPING_PROBLEMS, SEND_REASONS, type MappingProblem, type SendReason, type SendWarning } from "../constants"
import { jitter } from "./quota"

/** Gravação dos resultados das entregas do Google (ZC-98): situação, tentativa e métrica, no mesmo lugar para todos os caminhos. */

const MEASURED: Partial<Record<DeliveryStatus, GoogleResult>> = {
    simulado: "simulado",
    validado: "validado",
    processado: "processado",
    processado_avisos: "processado_avisos",
    bloqueado: "bloqueado",
    expirado: "expirado",
    incerto: "incerto",
    falha: "falha",
    aceito: "aceito",
    aguardando: "aguardando",
}

export interface Settlement {
    situacao: DeliveryStatus
    impedimentos?: Impediment[]
    motivo?: SendReason | null
    avisos?: SendWarning[]
    /** Volta à fila nesta data. */
    proximaEm?: Date
    google?: Partial<IGoogleDelivery>
}

const release = { "marketing.token": null, "marketing.reservadaAte": null }

/** Ainda sem resultado do Google: as situações em que a entrega pertence ao lote. */
export const inRequest = (request: Pick<IMarketingGoogleRequest, "_id">) => ({ "google.requestId": request._id, situacao: { $in: ["enviado", "aceito", "processando"] } } as const)
export const heldBy = (token: string) => ({ "marketing.estado": "pendente", "marketing.token": token } as const)

/** Entregas do lote, sem as que a eliminação desligou: a busca vai direto a elas, sem varrer as da empresa. */
export const itemIds = ({ itens }: Pick<IMarketingGoogleRequest, "itens">) => itens.flatMap((item) => (item.deliveryId ? [item.deliveryId] : []))

/** Quando começou a reserva que vence em `reservadaAte`. */
export const claimedAt = (reservadaAte: Date) => new Date(reservadaAte.getTime() - PROCESSING.reservaMs)

/**
 * Grava o resultado se a entrega ainda estiver como `held` descreve (reserva própria ou lote que a levou). Devolve a
 * entrega de antes, ou `null` quando outra execução, a eliminação ou uma correção passou na frente.
 */
async function write(delivery: IMarketingConversionDelivery, held: Record<string, unknown>, result: Settlement, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<IMarketingConversionDelivery | null> {
    const final = !result.proximaEm
    const google = { motivo: result.motivo ?? null, avisos: result.avisos ?? [], ultimaEm: now, ...result.google }
    const changed = (await MarketingConversionDelivery.findOneAndUpdate(
        { _id: delivery._id, companyId: delivery.companyId, ...held },
        {
            $set: {
                ...(result.situacao==="aceito"?{aceiteConfirmado:true}:{}),
                situacao: result.situacao,
                impedimentos: result.impedimentos ?? [],
                concluidaEm: final ? now : null,
                ...release,
                "marketing.estado": final ? "feito" : "pendente",
                ...(result.proximaEm ? { "marketing.proximaEm": result.proximaEm } : {}),
                ...Object.fromEntries(Object.entries(google).map(([key, value]) => [`google.${key}`, value])),
            },
            $inc: { "marketing.tentativas": 1 },
        },
        { session, returnDocument: "before" },
    ).lean()) as IMarketingConversionDelivery | null
    if (changed) await recordAttempt(changed, result.situacao, policy, now, session, result.motivo)
    return changed
}

/** Quem produziu o resultado: a tentativa de envio ou a consulta posterior ao aceite do Google. */
export type Phase = "envio" | "processamento"

/** Grava e mede. `false` = outra execução, a eliminação ou uma correção passou na frente. */
export async function settle(delivery: IMarketingConversionDelivery, held: Record<string, unknown>, result: Settlement, policy: RetentionPolicy, now: Date, phase: Phase = "envio"): Promise<boolean> {
    const before = await write(delivery, held, result, policy, now)
    if (before) await measure(before, result.situacao, now, phase)
    return before !== null
}

/**
 * Encerra o lote com o resultado de cada item na mesma transação: se o processo parar no meio, nada foi gravado e o lote
 * continua na recuperação. Vale uma vez.
 */
export async function closeRequest(
    request: IMarketingGoogleRequest,
    estado: "rejeitada" | "incerta",
    items: ReadonlyArray<{ delivery: IMarketingConversionDelivery; result: Settlement }>,
    policy: RetentionPolicy,
    now: Date,
    phase: Phase = "envio",
): Promise<void> {
    const { _id, companyId } = request
    const saved = await inTransaction(async (session) => {
        const done: Array<{ before: IMarketingConversionDelivery; situacao: DeliveryStatus }> = []
        const closed = await MarketingGoogleRequest.updateOne({ _id, companyId, estado: { $in: ["transmitindo", "processando"] } }, { $set: { estado } }, { session })
        if (closed.matchedCount === 0) return done
        for (const { delivery, result } of items) {
            const before = await write(delivery, inRequest(request), result, policy, now, session)
            if (before) done.push({ before, situacao: result.situacao })
        }
        return done
    })
    // Lote recuperado depois de uma parada: a chamada não pode ter passado do tempo limite dela.
    const endedAt = new Date(Math.min(now.getTime(), request.em.getTime() + GOOGLE_PROCESSING.timeoutMs))
    for (const { before, situacao } of saved) {
        if (phase === "envio" && estado === "rejeitada") await measureRecovery(before, situacao, "recusa_google")
        await measure(before, situacao, endedAt, phase)
    }
}

/**
 * Marca como aceitos os itens de um lote que o Google já aceitou, um por transação. O protocolo foi gravado antes: o item que
 * falhar aqui é retomado antes da consulta, com o horário do aceite, sem novo envio.
 */
export async function acceptItems(request: Pick<IMarketingGoogleRequest, "_id" | "companyId" | "itens" | "aceitoEm" | "avisoDoLote">, policy: RetentionPolicy): Promise<void> {
    const { _id, companyId, aceitoEm, avisoDoLote } = request
    if (!aceitoEm) return
    const held = { "google.requestId": _id, situacao: "enviado" } as const
    const pending = (await MarketingConversionDelivery.find({ companyId, _id: { $in: itemIds(request) }, ...held }).sort({ "google.posicao": 1 }).lean()) as IMarketingConversionDelivery[]
    for (const delivery of pending) {
        const avisos: SendWarning[] = [...(delivery.google?.avisos ?? []), ...(avisoDoLote ? (["aviso_do_lote"] as const) : [])]
        const before = await inTransaction((session) => write(delivery, held, { situacao: "aceito", avisos }, policy, aceitoEm, session))
        if (before) {
            await measureRecovery(before, "aceito", "protocolo_google")
            await measure(before, "aceito", aceitoEm, "envio")
        }
    }
}

const isFact = (result: GoogleResult): result is GoogleFactResult => !["simulado", "validado", "aceito", "aguardando"].includes(result)

/**
 * A tentativa vai da reserva à resposta do Google (ou à conclusão sem chamada); o resultado que o Google só dá depois do
 * aceite é contado à parte. Falha na medição não muda o fluxo.
 */
async function measure(before: IMarketingConversionDelivery, situacao: DeliveryStatus, endedAt: Date, phase: Phase): Promise<void> {
    const result = MEASURED[situacao]
    if (!result) return
    if (phase === "processamento") observeGoogleProcessing(result)
    else {
        const { reservadaAte } = before.marketing
        const startedAt = reservadaAte ? claimedAt(reservadaAte) : (before.google?.tentativaEm ?? endedAt)
        observeGoogleAttempt(result, Math.max(0, (endedAt.getTime() - startedAt.getTime()) / 1000))
    }
    if (before.modo !== "transmissao" || !isFact(result)) return
    try {
        await measureFact(before, result)
    } catch (error) {
        loggerFor({ companyId: String(before.companyId), module: "marketing" }).warn({ err: error }, "[marketing] Medição do envio ao Google não registrada")
    }
}

type Marked = { _id: Types.ObjectId; ocorridaEm: Date; consolidadaEm: Types.ObjectId | null }

/** Um marco conta uma vez por destino, seja qual for a revisão ou a repetição; o sucesso depois de outro resultado é recuperação. */
async function measureFact({ companyId, conversionId, destino }: IMarketingConversionDelivery, result: GoogleFactResult): Promise<void> {
    const read = async (_id: Types.ObjectId) => (await MarketingConversion.findOne({ _id, companyId }, "ocorridaEm consolidadaEm").lean()) as Marked | null
    let conversion = await read(conversionId)
    // Depois de uma mescla, os marcadores ficam na ocorrência que valeu.
    while (conversion?.consolidadaEm) conversion = await read(conversion.consolidadaEm)
    if (!conversion) return
    const own = { _id: conversion._id, companyId }
    const success = result === "processado" || result === "processado_avisos"
    const first = await MarketingConversion.updateOne({ ...own, googleContadas: { $ne: destino } }, { $addToSet: { googleContadas: destino, ...(success ? { googleProcessadas: destino } : {}) } })
    if (first.modifiedCount > 0) observeGoogleFact(result)
    else {
        const recovered = success ? await MarketingConversion.updateOne({ ...own, googleProcessadas: { $ne: destino } }, { $addToSet: { googleProcessadas: destino } }) : null
        if (!recovered?.modifiedCount) return
        observeGoogleRecovery()
    }
    if (success) observeGoogleDelay(conversion.ocorridaEm)
}

/** Repetição com espera crescente até o limite de falhas; o que não se resolve sozinho encerra e aguarda uma pessoa. */
export function failure(delivery: Pick<IMarketingConversionDelivery, "google" | "modo">, motivo: SendReason, now: Date, options: { ate?: Date; avisos?: SendWarning[] } = {}): Settlement {
    const quota = motivo === "limite_minuto" || motivo === "limite_diario"
    const falhas = (delivery.google?.falhas ?? 0) + (quota ? 0 : 1)
    const google = { falhas }
    // A validação é avulsa: quem pediu decide se repete.
    if (delivery.modo !== "validacao_externa" && SEND_REASONS[motivo].classe === "nova_tentativa" && falhas < GOOGLE_PROCESSING.maxFalhas) {
        const wait = motivo === "clique_recente" || motivo === "acao_recente" ? GOOGLE_PROCESSING.esperaCliqueMs : Math.min(60_000 * 2 ** (falhas - 1), GOOGLE_PROCESSING.consultaMaximaMs)
        return { situacao: "aguardando", motivo, avisos: options.avisos, proximaEm: options.ate ?? new Date(now.getTime() + jitter(wait)), google }
    }
    const situacao: DeliveryStatus = motivo === "evento_vencido" || motivo === "clique_vencido" ? "expirado" : motivo === "sem_confirmacao" || motivo === "processamento_sem_retorno" ? "incerto" : "falha"
    return { situacao, motivo, avisos: options.avisos, google }
}

const isProblem = (motivo: string): motivo is MappingProblem => (MAPPING_PROBLEMS as readonly string[]).includes(motivo)

/** Problema que só a configuração resolve: aparece no vínculo até ele ser corrigido. */
export async function flagMapping(companyId: Types.ObjectId, mappingId: Types.ObjectId | null | undefined, motivo: string): Promise<void> {
    if (mappingId && isProblem(motivo)) await MarketingGoogleMapping.updateOne({ _id: mappingId, companyId }, { $set: { problema: motivo } })
}

/** Avisa as telas dos leads afetados. Falha no aviso não muda o resultado. */
export async function publishDeliveries(companyId: Types.ObjectId, conversionIds: readonly Types.ObjectId[]): Promise<void> {
    try {
        const leadIds = await MarketingConversion.distinct("leadId", { companyId, _id: { $in: [...conversionIds] } })
        const leads = (await Lead.find({ companyId, _id: { $in: leadIds } }, "_id companyId filialId").lean()) as ILead[]
        for (const lead of leads) await publishLeadOrigin(lead)
    } catch (error) {
        loggerFor({ companyId: String(companyId), module: "marketing" }).warn({ err: error }, "[marketing] Aviso de envio ao Google não publicado")
    }
}
