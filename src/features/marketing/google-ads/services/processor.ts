import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingGoogleRequest, type IMarketingGoogleRequest } from "@/lib/db/models/MarketingGoogleRequest"
import { logger, loggerFor } from "@/lib/logger"
import { marketingAvailability } from "../../conversions/services/availability"
import { claimNext, postpone } from "../../conversions/services/queue"
import { getRetentionPolicy } from "../../services/policy-service"
import { GoogleApiError, GoogleUnknownError, retrieveStatus } from "../client"
import { GOOGLE_PROCESSING, SEND_REASONS } from "../constants"
import { readStatus, type ItemResult } from "../reasons"
import { keepsAuthority } from "./authority"
import { markUncertain, transmit, validateExternally, type ReservedDelivery } from "./dispatch"
import { evaluateGoogle, type GoogleContext } from "./evaluate"
import { failure, flagMapping, publishDeliveries, settle, type Settlement } from "./outcomes"
import { jitter, takeQuota } from "./quota"
import { accessTokenOf, ConnectionUnavailable, TokenBusy } from "./tokens"

/**
 * Rotina `marketing-google-ads` (ZC-98): avalia e envia as entregas do Google e acompanha os lotes aceitos. O estado fica
 * no banco: uma parada em qualquer ponto é retomada, e o lote sem confirmação nunca é repetido sozinho.
 */

interface Tally {
    avaliadas: number
    lotes: number
    consultas: number
    falhas: number
}

async function contextFor(companyId: Types.ObjectId): Promise<GoogleContext> {
    const now = new Date()
    const [availability, policy] = await Promise.all([marketingAvailability(String(companyId), now), getRetentionPolicy()])
    const known = new Map<string, Promise<boolean>>()
    const authority: GoogleContext["authority"] = (company, userId) => {
        const key = userId ?? ""
        const answer = known.get(key) ?? keepsAuthority(String(company), userId)
        known.set(key, answer)
        return answer
    }
    return { availability, policy, now, authority }
}

const heldBy = (token: string) => ({ "marketing.estado": "pendente", "marketing.token": token })
const EXPIRED = new Set(["clique_fora_da_janela"])

/** Avalia o item reservado; devolve-o só quando há dados a enviar. */
async function assess(delivery: IMarketingConversionDelivery, token: string, context: GoogleContext): Promise<ReservedDelivery | null> {
    const { policy, now } = context
    const { resultado } = await evaluateGoogle(delivery, context)
    const close = (result: Settlement) => settle(delivery, heldBy(token), result, policy, now)
    if (resultado.tipo === "substituido") await close({ situacao: "substituido" })
    else if (resultado.tipo === "aguardar") {
        const waiting = delivery.situacao === "aguardando" && delivery.google?.motivo === resultado.motivo
        // Esperar não é tentativa: só a primeira vez aparece no histórico.
        if (waiting) await MarketingConversionDelivery.updateOne({ _id: delivery._id, companyId: delivery.companyId, ...heldBy(token) }, { $set: { "marketing.token": null, "marketing.reservadaAte": null, "marketing.proximaEm": resultado.ate } })
        else await close({ situacao: "aguardando", motivo: resultado.motivo, proximaEm: resultado.ate })
    } else if (resultado.tipo === "impedido") {
        const { impedimentos, mapping } = resultado
        await close({ situacao: impedimentos.some((item) => EXPIRED.has(item)) ? "expirado" : "bloqueado", impedimentos, google: { mapeamentoId: mapping?._id ?? delivery.google?.mapeamentoId ?? null } })
        if (impedimentos.includes("autoridade_ausente")) await flagMapping(delivery.companyId, mapping?._id, "autoridade_ausente")
    } else if (delivery.modo === "simulacao") {
        await close({ situacao: "simulado", avisos: resultado.avisos, google: { mapeamentoId: resultado.mapping._id, configuracao: resultado.configuracao } })
    } else return { delivery, token, ready: resultado }
    return null
}

/** Falha inesperada do CRM antes de qualquer chamada: o item volta com espera crescente. */
async function assessSafely(delivery: IMarketingConversionDelivery, token: string, context: GoogleContext, tally: Tally): Promise<ReservedDelivery | null> {
    try {
        tally.avaliadas += 1
        return await assess(delivery, token, context)
    } catch (error) {
        tally.falhas += 1
        loggerFor({ companyId: String(delivery.companyId), module: "marketing" }).error({ err: error, itemId: String(delivery._id) }, "[marketing] Falha ao avaliar uma conversão do Google Ads")
        await settle(delivery, heldBy(token), failure(delivery, "instabilidade", new Date()), context.policy, new Date()).catch(() => false)
        return null
    }
}

const batchKey = ({ ready }: ReservedDelivery) => `${String(ready.conexaoId)}:${ready.destino.loginId}`

/** Reserva e processa um lote de uma empresa: mesma ação e mesmo modo. */
async function processBatch(companyId: Types.ObjectId, dueAt: Date, tally: Tally): Promise<boolean> {
    const base = { companyId, "google.acaoId": { $type: "string" } }
    const first = await claimNext(MarketingConversionDelivery, dueAt, base)
    if (!first) return false
    const context = await contextFor(companyId)
    const claimed = [first]
    const limit = first.item.modo === "validacao_externa" ? 1 : Math.min(GOOGLE_PROCESSING.lote, first.item.google?.loteMaximo ?? GOOGLE_PROCESSING.lote)
    while (claimed.length < limit) {
        const next = await claimNext(MarketingConversionDelivery, dueAt, { ...base, destino: first.item.destino, modo: first.item.modo })
        if (!next) break
        claimed.push(next)
        // Um item em isolamento não volta a um lote grande.
        if ((next.item.google?.loteMaximo ?? limit) < claimed.length) {
            const last = claimed.pop()!
            await postpone(MarketingConversionDelivery, last.item, last.token, new Date(Date.now() - 60_000))
            break
        }
    }
    const groups = new Map<string, ReservedDelivery[]>()
    for (const { item, token } of claimed) {
        const ready = await assessSafely(item, token, context, tally)
        if (ready) groups.set(batchKey(ready), [...(groups.get(batchKey(ready)) ?? []), ready])
    }
    for (const group of groups.values()) {
        try {
            tally.lotes += 1
            if (first.item.modo === "validacao_externa") await validateExternally(group[0]!, context)
            else await transmit(group, context)
        } catch (error) {
            tally.falhas += 1
            loggerFor({ companyId: String(companyId), module: "marketing" }).error({ err: error }, "[marketing] Falha ao enviar conversões ao Google Ads")
            // Antes da chamada, a reserva ainda é nossa e o item volta; depois dela, vale o lote gravado.
            for (const { delivery, token } of group) await settle(delivery, heldBy(token), failure(delivery, "instabilidade", new Date()), context.policy, new Date()).catch(() => false)
        }
    }
    await publishDeliveries(companyId, claimed.map(({ item }) => item.conversionId))
    return true
}

/** Processa agora uma entrega (validação ou nova tentativa pedida por uma pessoa). */
export async function processOne(delivery: Pick<IMarketingConversionDelivery, "_id" | "companyId" | "conversionId">): Promise<void> {
    const claimed = await claimNext(MarketingConversionDelivery, new Date(), { _id: delivery._id, companyId: delivery.companyId })
    if (!claimed) return
    const context = await contextFor(delivery.companyId)
    const tally: Tally = { avaliadas: 0, lotes: 0, consultas: 0, falhas: 0 }
    const ready = await assessSafely(claimed.item, claimed.token, context, tally)
    if (ready) {
        try {
            if (ready.delivery.modo === "validacao_externa") await validateExternally(ready, context)
            else await transmit([ready], context)
        } catch (error) {
            loggerFor({ companyId: String(delivery.companyId), module: "marketing" }).error({ err: error, itemId: String(delivery._id) }, "[marketing] Falha ao enviar uma conversão ao Google Ads")
            await settle(claimed.item, heldBy(claimed.token), failure(claimed.item, "instabilidade", new Date()), context.policy, new Date())
        }
    }
    await publishDeliveries(delivery.companyId, [delivery.conversionId])
}

function settlementOf(delivery: IMarketingConversionDelivery, { tipo, motivo, avisos }: ItemResult, now: Date): Settlement {
    const all = [...new Set([...(delivery.google?.avisos ?? []), ...avisos])]
    // O horário do clique é uma limitação do CRM, não uma ressalva do Google.
    if (tipo === "processado") return { situacao: avisos.length > 0 ? "processado_avisos" : "processado", motivo, avisos: all }
    return failure(delivery, motivo ?? "sem_confirmacao", now, { avisos: all })
}

async function checkRequest(request: IMarketingGoogleRequest): Promise<void> {
    const { companyId } = request
    const policy = await getRetentionPolicy()
    const now = new Date()
    if (request.estado === "transmitindo") {
        // O processo parou entre a chamada e a gravação da resposta.
        await publishDeliveries(companyId, await markUncertain(request, { policy }, "sem_confirmacao"))
        return
    }
    if (request.limiteEm <= now) {
        await publishDeliveries(companyId, await markUncertain(request, { policy }, "processamento_sem_retorno"))
        return
    }
    const wait = Math.min(GOOGLE_PROCESSING.primeiraConsultaMs * GOOGLE_PROCESSING.multiplicador ** (request.consultas + 1), GOOGLE_PROCESSING.consultaMaximaMs)
    const later = (proximaEm = new Date(now.getTime() + jitter(wait))) => MarketingGoogleRequest.updateOne({ _id: request._id, companyId, estado: "processando" }, { $set: { proximaEm }, $inc: { consultas: 1 } })
    const quota = await takeQuota("consulta", now)
    if (!quota.ok) {
        await later(quota.ate)
        return
    }
    let results: Map<number, ItemResult> | null
    try {
        const access = await accessTokenOf(companyId, request.conexaoId)
        const answer = await retrieveStatus(access, decryptSecret(request.protocolo!))
        results = readStatus(answer.requestStatusPerDestination?.[0], request.itens.map((item) => item.posicao))
    } catch (error) {
        if (!(error instanceof ConnectionUnavailable || error instanceof TokenBusy || error instanceof GoogleApiError || error instanceof GoogleUnknownError)) throw error
        await later()
        return
    }
    const own = { "google.requestId": request._id, situacao: { $in: ["enviado", "aceito", "processando"] } }
    if (!results) {
        await MarketingConversionDelivery.updateMany({ companyId, ...own }, { $set: { situacao: "processando" } })
        await later()
        return
    }
    const ids = request.itens.flatMap((item) => (item.deliveryId ? [item.deliveryId] : []))
    const deliveries = (await MarketingConversionDelivery.find({ companyId, _id: { $in: ids }, ...own }).lean()) as IMarketingConversionDelivery[]
    for (const delivery of deliveries) {
        const result = results.get(delivery.google?.posicao ?? -1)
        if (!result) continue
        await settle(delivery, own, settlementOf(delivery, result, now), policy, now)
        if (result.motivo && SEND_REASONS[result.motivo].classe === "vinculo") await flagMapping(companyId, delivery.google?.mapeamentoId, result.motivo)
    }
    // Por último: se parar antes, a consulta se repete e só alcança o que faltou.
    await MarketingGoogleRequest.updateOne({ _id: request._id, companyId }, { $set: { estado: "concluida" } })
    await publishDeliveries(companyId, deliveries.map((item) => item.conversionId))
}

async function checkRequests(deadline: number, tally: Tally): Promise<void> {
    while (Date.now() < deadline) {
        const now = new Date()
        const request = (await MarketingGoogleRequest.findOneAndUpdate(
            { estado: { $in: ["transmitindo", "processando"] }, proximaEm: { $lte: now } },
            { $set: { proximaEm: new Date(now.getTime() + GOOGLE_PROCESSING.reservaMs) } },
            { sort: { proximaEm: 1 }, returnDocument: "after" },
        ).lean()) as IMarketingGoogleRequest | null
        if (!request) return
        try {
            tally.consultas += 1
            await checkRequest(request)
        } catch (error) {
            tally.falhas += 1
            loggerFor({ companyId: String(request.companyId), module: "marketing" }).error({ err: error, loteId: String(request._id) }, "[marketing] Falha ao consultar um lote do Google Ads")
        }
    }
}

async function run(startedAt: Date): Promise<string> {
    await dbConnect()
    const deadline = Date.now() + GOOGLE_PROCESSING.orcamentoMs
    const tally: Tally = { avaliadas: 0, lotes: 0, consultas: 0, falhas: 0 }
    await checkRequests(deadline, tally)
    const due = { "google.acaoId": { $type: "string" }, "marketing.estado": "pendente", "marketing.proximaEm": { $lte: startedAt } }
    let companies: Types.ObjectId[] = await MarketingConversionDelivery.distinct("companyId", due)
    // Um lote por empresa a cada volta: quem tem muito volume não segura as outras.
    for (let round = 0; round < GOOGLE_PROCESSING.lotesPorEmpresa && companies.length > 0; round += 1) {
        const remaining: Types.ObjectId[] = []
        for (const companyId of companies) {
            if (Date.now() >= deadline) break
            if (await processBatch(companyId, startedAt, tally)) remaining.push(companyId)
        }
        companies = remaining
    }
    if (tally.avaliadas + tally.consultas + tally.falhas > 0) logger.info(tally, "[marketing] Google Ads processado")
    return `Avaliadas: ${tally.avaliadas}; lotes enviados ou validados: ${tally.lotes}; consultas: ${tally.consultas}; falhas: ${tally.falhas}`
}

let running: Promise<string> | null = null

/** Uma execução por vez no processo; entre processos valem a reserva da rotina, a de cada item e a de cada lote. */
export function runGoogleAdsRoutine(startedAt = new Date()): Promise<string> {
    running ??= run(startedAt).finally(() => {
        running = null
    })
    return running
}
