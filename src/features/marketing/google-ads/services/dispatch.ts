import { Types } from "mongoose"
import { encryptSecret } from "@/lib/crypto/secretBox"
import { inTransaction } from "@/lib/db/transaction"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingGoogleConnection } from "@/lib/db/models/MarketingGoogleConnection"
import { MarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import { MarketingGoogleRequest, type IMarketingGoogleRequest } from "@/lib/db/models/MarketingGoogleRequest"
import { loggerFor } from "@/lib/logger"
import type { Impediment } from "../../conversions/constants"
import { newExpiry } from "../../utils/expiration"
import { GoogleApiError, GoogleUnknownError, ingestEvents } from "../client"
import { GOOGLE_PROCESSING, SEND_REASONS, type SendWarning } from "../constants"
import { buildIngestBody, type GoogleEvent } from "../payload"
import { rejectionReason, type GoogleRejection } from "../reasons"
import { evaluateGoogle, type GoogleContext, type ReadyDelivery } from "./evaluate"
import { failure, flagMapping, settle, type Settlement } from "./outcomes"
import { jitter, takeQuota } from "./quota"
import { accessTokenOf, ConnectionUnavailable, markReconnect, TokenBusy } from "./tokens"

export interface ReservedDelivery {
    delivery: IMarketingConversionDelivery
    token: string
    ready: ReadyDelivery
}

const heldBy = (token: string) => ({ "marketing.estado": "pendente", "marketing.token": token })

async function settleAll(items: readonly ReservedDelivery[], context: GoogleContext, result: (item: ReservedDelivery) => Settlement): Promise<void> {
    for (const item of items) await settle(item.delivery, heldBy(item.token), result(item), context.policy, context.now)
}

/** Token de acesso, ou o motivo de o lote inteiro esperar. */
async function openAccess(items: readonly ReservedDelivery[], context: GoogleContext): Promise<string | null> {
    const { companyId } = items[0]!.delivery
    try {
        const access = await accessTokenOf(companyId, items[0]!.ready.conexaoId)
        const quota = await takeQuota("envio", context.now)
        if (quota.ok) return access
        await settleAll(items, context, (item) => failure(item.delivery, quota.motivo, context.now, { ate: quota.ate }))
    } catch (error) {
        if (error instanceof ConnectionUnavailable) await settleAll(items, context, () => ({ situacao: "bloqueado", impedimentos: ["conexao_indisponivel"] }))
        else if (error instanceof TokenBusy) await settleAll(items, context, (item) => failure(item.delivery, "instabilidade", context.now))
        else throw error
    }
    return null
}

const sameTarget = (a: ReadyDelivery, b: ReadyDelivery) => String(a.conexaoId) === String(b.conexaoId) && a.destino.loginId === b.destino.loginId && a.destino.contaId === b.destino.contaId && a.destino.acaoId === b.destino.acaoId

interface OpenedBatch {
    request: IMarketingGoogleRequest
    eventos: GoogleEvent[]
    avisos: Map<string, SendWarning[]>
    enviados: ReservedDelivery[]
}

/**
 * Última conferência e registro do lote na mesma transação, que escreve nas autorizações usadas: revogação e eliminação
 * simultâneas obrigam a reler. A partir daqui o item sai da fila; se o processo parar, o lote parado vira resultado
 * incerto, nunca um segundo envio.
 */
function openBatch(items: readonly ReservedDelivery[], context: GoogleContext): Promise<OpenedBatch | null> {
    const { policy } = context
    const { companyId } = items[0]!.delivery
    return inTransaction(async (session) => {
        const now = new Date()
        const enviados: ReservedDelivery[] = []
        for (const item of items) {
            const current = (await MarketingConversionDelivery.findOne({ _id: item.delivery._id, companyId, ...heldBy(item.token) }, null, { session }).lean()) as IMarketingConversionDelivery | null
            if (!current) continue
            const { resultado } = await evaluateGoogle(current, { ...context, now, session })
            // O que mudou desde a primeira avaliação volta à fila e recebe lá o motivo.
            if (resultado.tipo !== "pronto" || !sameTarget(resultado, items[0]!.ready)) continue
            enviados.push({ ...item, delivery: current, ready: resultado })
        }
        if (enviados.length === 0) return null
        const consents = new Map(enviados.flatMap((item) => item.ready.autorizacoes).map((record) => [String(record._id), record._id]))
        const locked = await MarketingConsent.updateMany({ _id: { $in: [...consents.values()] }, companyId, estado: "autorizada", conflitoEm: null }, { $inc: { usos: 1 } }, { session })
        if (locked.matchedCount !== consents.size) throw new Error("Autorização encerrada durante a conferência")
        const { conexaoId, destino } = enviados[0]!.ready
        const expiry = newExpiry(policy, "retencaoEvidencias", now)
        const request: IMarketingGoogleRequest = {
            _id: new Types.ObjectId(),
            companyId,
            conexaoId,
            ...destino,
            itens: enviados.map((item, posicao) => ({ posicao, deliveryId: item.delivery._id })),
            estado: "transmitindo",
            protocolo: null,
            em: now,
            consultas: 0,
            proximaEm: new Date(now.getTime() + GOOGLE_PROCESSING.reservaMs),
            limiteEm: new Date(now.getTime() + GOOGLE_PROCESSING.limiteConsultaMs),
            politicaVersao: expiry.versao,
            venceEm: expiry.venceEm,
        }
        await MarketingGoogleRequest.create([request], { session })
        for (const [posicao, { delivery, ready }] of enviados.entries()) {
            await MarketingConversionDelivery.updateOne(
                { _id: delivery._id, companyId },
                {
                    $set: {
                        situacao: "enviado",
                        impedimentos: [],
                        "marketing.estado": "feito",
                        "marketing.token": null,
                        "marketing.reservadaAte": null,
                        "google.requestId": request._id,
                        "google.posicao": posicao,
                        "google.mapeamentoId": ready.mapping._id,
                        "google.configuracao": ready.configuracao,
                        "google.motivo": null,
                        "google.avisos": ready.avisos,
                        "google.ultimaEm": now,
                    },
                },
                { session },
            )
        }
        return { request, eventos: enviados.map((item) => item.ready.evento), avisos: new Map(enviados.map((item) => [String(item.delivery._id), item.ready.avisos])), enviados }
    })
}

const inRequest = (request: Pick<IMarketingGoogleRequest, "_id">) => ({ "google.requestId": request._id, situacao: { $in: ["enviado", "aceito", "processando"] } })

/** Acesso recusado: renova o token na próxima tentativa; a segunda recusa seguida é tratada como falta de permissão. */
const isExpiredToken = ({ status }: GoogleRejection, delivery: IMarketingConversionDelivery) => status === 401 && (delivery.google?.falhas ?? 0) === 0

/** O Google recusou o lote inteiro: nada foi registrado. Separa o item culpado e devolve os demais à fila. */
async function rejectBatch({ request, enviados }: OpenedBatch, rejection: GoogleRejection, context: GoogleContext): Promise<void> {
    const { policy } = context
    const now = new Date()
    const motivo = rejectionReason(rejection)
    const { companyId } = request
    await MarketingGoogleRequest.updateOne({ _id: request._id, companyId }, { $set: { estado: "rejeitada" } })
    if (rejection.status === 401) await MarketingGoogleConnection.updateOne({ _id: request.conexaoId, companyId }, { $set: { accessToken: null, accessVenceEm: null } })
    const isolates = motivo === "dados_recusados" && enviados.length > 1
    const guilty = new Set(rejection.posicoes)
    for (const [posicao, item] of enviados.entries()) {
        let result: Settlement
        if (isExpiredToken(rejection, item.delivery)) result = { situacao: "aguardando", motivo: "instabilidade", proximaEm: now, google: { falhas: 1 } }
        else if (!isolates || guilty.has(posicao)) result = failure(item.delivery, motivo, now)
        else result = { situacao: "aguardando", motivo: null, proximaEm: now, google: { loteMaximo: guilty.size > 0 ? null : Math.max(1, Math.floor(enviados.length / 2)) } }
        await settle(item.delivery, inRequest(request), result, policy, now)
        if (SEND_REASONS[motivo].classe === "vinculo" && result.situacao === "falha") await flagMapping(companyId, item.ready.mapping._id, motivo)
    }
}

/** Sem confirmação de que chegou nem de que não chegou: encerra como incerto e só uma pessoa decide repetir. */
export async function markUncertain(request: IMarketingGoogleRequest, context: Pick<GoogleContext, "policy">, motivo: "sem_confirmacao" | "processamento_sem_retorno"): Promise<Types.ObjectId[]> {
    const now = new Date()
    const { companyId } = request
    await MarketingGoogleRequest.updateOne({ _id: request._id, companyId }, { $set: { estado: "incerta" } })
    const deliveries = (await MarketingConversionDelivery.find({ companyId, _id: { $in: request.itens.flatMap((item) => (item.deliveryId ? [item.deliveryId] : [])) }, ...inRequest(request) }).lean()) as IMarketingConversionDelivery[]
    for (const delivery of deliveries) await settle(delivery, inRequest(request), failure(delivery, motivo, now, { avisos: delivery.google?.avisos }), context.policy, now)
    return deliveries.map((item) => item.conversionId)
}

export async function transmit(items: readonly ReservedDelivery[], context: GoogleContext): Promise<void> {
    const access = await openAccess(items, context)
    if (!access) return
    const { companyId } = items[0]!.delivery
    const batch = await openBatch(items, context)
    const sent = new Set(batch?.enviados.map((item) => String(item.delivery._id)))
    // Quem ficou de fora solta a reserva e é avaliado de novo.
    for (const item of items) {
        if (!sent.has(String(item.delivery._id))) await MarketingConversionDelivery.updateOne({ _id: item.delivery._id, companyId, ...heldBy(item.token) }, { $set: { "marketing.token": null, "marketing.reservadaAte": null } })
    }
    if (!batch) return
    const { request, eventos, avisos } = batch
    const log = loggerFor({ companyId: String(companyId), module: "marketing" })
    let answer: Awaited<ReturnType<typeof ingestEvents>>
    try {
        answer = await ingestEvents(access, buildIngestBody(request, eventos, false))
    } catch (error) {
        if (error instanceof GoogleApiError) {
            log.warn({ status: error.rejection.status, codigo: error.rejection.codigo, itens: eventos.length }, "[marketing] Google recusou o lote de conversões")
            return rejectBatch(batch, error.rejection, context)
        }
        if (!(error instanceof GoogleUnknownError)) throw error
        log.warn({ itens: eventos.length }, "[marketing] Google não confirmou o lote de conversões")
        await markUncertain(request, context, "sem_confirmacao")
        return
    }
    if (!answer.requestId) {
        await markUncertain(request, context, "sem_confirmacao")
        return
    }
    const now = new Date()
    await MarketingGoogleRequest.updateOne(
        { _id: request._id, companyId, estado: "transmitindo" },
        { $set: { estado: "processando", protocolo: encryptSecret(answer.requestId), proximaEm: new Date(now.getTime() + jitter(GOOGLE_PROCESSING.primeiraConsultaMs)) } },
    )
    const extra: SendWarning[] = answer.fieldWarnings?.length ? ["aviso_do_lote"] : []
    for (const { delivery } of batch.enviados) await settle(delivery, inRequest(request), { situacao: "aceito", avisos: [...(avisos.get(String(delivery._id)) ?? []), ...extra] }, context.policy, now)
}

/** `validateOnly`: o Google confere e não registra nada; por isso não gera lote nem consulta. */
export async function validateExternally(item: ReservedDelivery, context: GoogleContext): Promise<void> {
    const access = await openAccess([item], context)
    if (!access) return
    const { policy } = context
    const { delivery, token, ready } = item
    const { companyId } = delivery
    // Os dados saem do CRM: a mesma última conferência da transmissão, na transação que disputa com a revogação.
    const last = await inTransaction(async (session): Promise<ReadyDelivery | Impediment[]> => {
        const { resultado } = await evaluateGoogle(delivery, { ...context, now: new Date(), session })
        if (resultado.tipo === "impedido") return resultado.impedimentos
        if (resultado.tipo !== "pronto" || !sameTarget(resultado, ready) || resultado.configuracao !== ready.configuracao) return ["vinculo_alterado"]
        const ids = resultado.autorizacoes.map((record) => record._id)
        const locked = await MarketingConsent.updateMany({ _id: { $in: ids }, companyId, estado: "autorizada", conflitoEm: null }, { $inc: { usos: 1 } }, { session })
        if (locked.matchedCount !== ids.length) throw new Error("Autorização encerrada durante a conferência")
        return resultado
    })
    const google = { mapeamentoId: ready.mapping._id, configuracao: ready.configuracao }
    if (Array.isArray(last)) {
        await settle(delivery, heldBy(token), { situacao: "bloqueado", impedimentos: last, google }, policy, new Date())
        return
    }
    try {
        const answer = await ingestEvents(access, buildIngestBody(last.destino, [last.evento], true))
        const now = new Date()
        const saved = await settle(delivery, heldBy(token), { situacao: "validado", avisos: [...last.avisos, ...(answer.fieldWarnings?.length ? (["campo_ignorado"] as const) : [])], google }, policy, now)
        if (saved) await MarketingGoogleMapping.updateOne({ _id: ready.mapping._id, companyId, configuracao: ready.configuracao }, { $set: { validada: { configuracao: ready.configuracao, em: now }, problema: null } })
    } catch (error) {
        const motivo = error instanceof GoogleApiError ? rejectionReason(error.rejection) : error instanceof GoogleUnknownError ? "instabilidade" : null
        if (!motivo) throw error
        if (error instanceof GoogleApiError && error.rejection.status === 401) await markReconnect(companyId, ready.conexaoId)
        const result = failure(delivery, motivo, new Date())
        await settle(delivery, heldBy(token), { ...result, google: { ...result.google, ...google } }, policy, new Date())
        await flagMapping(companyId, ready.mapping._id, motivo)
    }
}
