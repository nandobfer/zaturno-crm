import { randomUUID } from "crypto"
import { PlanLimitError, releaseQuota, type QuotaReservation } from "@/features/company-plan/services/plan-limits"
import { consumeCampaignDispatch } from "./plan-quota"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Campaign, type ICampaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient, type ICampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { EMPTY_RECIPIENT_SEND, recipientKey } from "./send-state"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { WhatsAppSendAttempt } from "@/lib/db/models/WhatsAppSendAttempt"
import { loggerFor, logger } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { loadNumber, type NumberCredentials } from "@/features/whatsapp/numbers/credentials"
import { templateRecipientsLast24h } from "@/features/whatsapp/idempotency/send-attempts"
import { findApprovedCompanyTemplate } from "@/features/whatsapp/templates/template-service"
import { sendOutbound } from "@/features/whatsapp/outbound"
import { messagingTierLimit } from "../utils/messaging-tier"
import { nextSendSlot, sendIntervalMs } from "../utils/dispatch"
import { channelUserIdOf, loadRecipientContexts } from "../services/dispatch-data"
import { buildCampaignBase, instructionFor, renderFor, type CampaignMessageBase } from "./message-builder"
import { decideSendFailure } from "./failure-policy"
import { applyRecipientSent } from "./recipient-sent"
import { CAMPAIGN_NUMBER_INACTIVE_MESSAGE, CAMPAIGN_NUMBER_REMOVED_MESSAGE, DISPATCHING_STATUSES, failPendingCampaignsOfNumber, NUMBER_LOSS_MESSAGES } from "./number-removed"
import { WHATSAPP_NOT_CONFIGURED, WHATSAPP_NUMBER_INACTIVE } from "@/features/whatsapp/constants"

/**
 * Motor de disparo de campanhas (substitui o orquestrador do Sipal). Um TICK percorre as campanhas
 * agendadas/em envio com início vencido e, para cada uma (com lease no Mongo — no máximo uma
 * instância por campanha):
 * 1. pelo número de envio DA CAMPANHA (ZC-37): removido → os pendentes falham com "não configurado";
 *    desativado → falham com "número desativado"; nos dois casos a campanha conclui;
 * 2. fora da janela (dias úteis, Brasília) → espera; cota de 24 h da WABA esgotada → limitação;
 * 3. envia no ritmo da campanha (`porMinuto`, cursor que só avança), reservando cada destinatário
 *    por 5 min com a chave `campaign:{campanha}:{destinatário}:{seq}` — uma queda no meio reusa a
 *    chave e `sendOutbound` não envia duas vezes;
 * 4. trata a recusa (`failure-policy.ts`): pausa automática, limitação, nova tentativa ou falha;
 * 5. sem pendentes → conclui.
 * Relógio: `setInterval` de 5 s no `instrumentation.ts` (Docker) e Vercel Cron a cada minuto em
 * `/api/routines/campaign-dispatch-tick` (mesmo motor). Não usa o agendador de rotinas.
 */

export const DISPATCH_TICK_MS = 5_000
export const CAMPAIGN_LEASE_MS = 2 * 60_000
export const RECIPIENT_RESERVATION_MS = 5 * 60_000
/** Quanto envio atrasado o cursor recupera de uma vez (evita rajada depois de uma parada longa). */
const MAX_CATCH_UP_MS = 60_000
const MAX_CAMPAIGNS_PER_TICK = 20

const INSTANCE_ID = `${process.pid}-${randomUUID().slice(0, 8)}`

export interface DispatchTickOptions {
    /** Tempo máximo do tick (a Vercel corta a função; o Docker roda a cada 5 s). */
    budgetMs: number
    now?: () => Date
    owner?: string
}

export interface DispatchTickResult {
    campanhas: number
    enviados: number
    falhas: number
}

const publishCampaign = (campaign: Pick<ICampaign, "_id" | "companyId">, status: string) =>
    publishCompanyEvent({ companyId: String(campaign.companyId), filialId: null, event: "campaign-updated", payload: { campaignId: String(campaign._id), status } })

async function acquireLease(campaignId: Types.ObjectId, owner: string, now: Date): Promise<ICampaign | null> {
    return (await Campaign.findOneAndUpdate(
        {
            _id: campaignId,
            status: { $in: DISPATCHING_STATUSES },
            $or: [{ "disparo.lease": null }, { "disparo.lease.ate": { $lt: now } }, { "disparo.lease.owner": owner }],
        },
        { $set: { "disparo.lease": { owner, ate: new Date(now.getTime() + CAMPAIGN_LEASE_MS) } } },
        { returnDocument: "after" },
    ).lean()) as ICampaign | null
}

/** Solta o lease só se ainda for desta instância (nunca apaga o de outra). */
const releaseLease = (campaignId: Types.ObjectId, owner: string, extra: Record<string, unknown> = {}) =>
    Campaign.updateOne({ _id: campaignId, "disparo.lease.owner": owner }, { $set: { "disparo.lease": null, ...extra } })

async function reserveNext(campaign: ICampaign, now: Date): Promise<ICampaignRecipient | null> {
    return (await CampaignRecipient.findOneAndUpdate(
        {
            companyId: campaign.companyId,
            campaignId: campaign._id,
            status: "pendente",
            $and: [
                { $or: [{ "envio.reservadoAte": null }, { "envio.reservadoAte": { $lt: now } }, { envio: null }] },
                { $or: [{ "envio.proximaTentativaEm": null }, { "envio.proximaTentativaEm": { $lte: now } }, { envio: null }] },
            ],
        },
        { $set: { "envio.reservadoAte": new Date(now.getTime() + RECIPIENT_RESERVATION_MS) } },
        { sort: { _id: 1 }, returnDocument: "after" },
    ).lean()) as ICampaignRecipient | null
}

async function pauseCampaign(campaign: ICampaign, owner: string, motivo: string, mensagem: string | null, now: Date) {
    await Campaign.updateOne(
        { _id: campaign._id, status: "em_disparo", "disparo.lease.owner": owner },
        { $set: { status: "pausada", "disparo.pausa": { motivo, mensagem, desde: now }, "disparo.limitacao": null, "disparo.lease": null, "disparo.atualizadoEm": now } },
    )
    loggerFor({ companyId: String(campaign.companyId) }).warn({ campaignId: String(campaign._id), motivo }, "[campaigns] Disparo pausado automaticamente")
    await publishCampaign(campaign, "pausada")
}

/** Campanha agendada sem saldo do plano no horário de disparo: pausa automática `PLAN_LIMIT`; nada é enviado. */
async function pauseScheduledForPlanLimit(campaign: ICampaign, owner: string, mensagem: string, now: Date) {
    await Campaign.updateOne(
        { _id: campaign._id, status: "agendada", "disparo.lease.owner": owner },
        { $set: { status: "pausada", "disparo.pausa": { motivo: "PLAN_LIMIT", mensagem, desde: now }, "disparo.limitacao": null, "disparo.lease": null, "disparo.atualizadoEm": now } },
    )
    loggerFor({ companyId: String(campaign.companyId) }).warn({ campaignId: String(campaign._id), motivo: "PLAN_LIMIT" }, "[campaigns] Disparo pausado: limite do plano atingido")
    await publishCampaign(campaign, "pausada")
}

async function concludeIfDone(campaign: ICampaign, owner: string, now: Date): Promise<boolean> {
    const pending = await CampaignRecipient.countDocuments({ companyId: campaign.companyId, campaignId: campaign._id, status: "pendente" })
    if (pending > 0) return false
    const done = await Campaign.updateOne(
        { _id: campaign._id, status: "em_disparo", "disparo.lease.owner": owner },
        { $set: { status: "concluida", "disparo.concluidoEm": now, "disparo.limitacao": null, "disparo.lease": null, "disparo.atualizadoEm": now } },
    )
    if (done.modifiedCount) {
        loggerFor({ companyId: String(campaign.companyId) }).info({ campaignId: String(campaign._id) }, "[campaigns] Envios da campanha concluídos")
        await publishCampaign(campaign, "concluida")
    }
    return true
}

const metaCodeOf = async (companyId: Types.ObjectId, idempotencyKey: string): Promise<number | null> => {
    const attempt = await WhatsAppSendAttempt.findOne({ companyId, idempotencyKey }).select({ result: 1 }).lean()
    return typeof attempt?.result?.metaCode === "number" ? attempt.result.metaCode : null
}

/** Processa uma campanha com o lease já tomado. Devolve envios bons e falhas definitivas. */
async function processCampaign(leased: ICampaign, owner: string, deadline: number, clock: () => Date): Promise<{ enviados: number; falhas: number }> {
    const companyId = String(leased.companyId)
    const log = loggerFor({ companyId, service: "campaigns.dispatch" })
    let campaign = leased
    let now = clock()
    const result = { enviados: 0, falhas: 0 }

    const numberId = campaign.whatsappNumberId ? String(campaign.whatsappNumberId) : null
    const loss = campaign.disparo?.motivoConclusao
    if (loss === CAMPAIGN_NUMBER_INACTIVE_MESSAGE || loss === CAMPAIGN_NUMBER_REMOVED_MESSAGE) {
        await failPendingCampaignsOfNumber(companyId, numberId, loss === CAMPAIGN_NUMBER_INACTIVE_MESSAGE ? "desativado" : "removido", now, campaign._id)
        await releaseLease(campaign._id, owner)
        return result
    }
    const number: NumberCredentials | null = await loadNumber(companyId, numberId)
    if (!number || !number.ativo) {
        await releaseLease(campaign._id, owner)
        await failPendingCampaignsOfNumber(companyId, numberId, number ? "desativado" : "removido", now)
        return result
    }
    // Destinatário antigo com `envio: null`: o Mongo recusa `$set` em `envio.*` dentro de `null`.
    await CampaignRecipient.updateMany({ companyId: campaign.companyId, campaignId: campaign._id, envio: null }, { $set: { envio: { ...EMPTY_RECIPIENT_SEND } } })
    if (campaign.status === "agendada") {
        // Limites do plano (ZC-12): a primeira entrada em disparo consome; sem saldo, pausa com o motivo (decisão do dono).
        let reservation: QuotaReservation | null = null
        try {
            reservation = await consumeCampaignDispatch(campaign, now)
        } catch (error) {
            if (!(error instanceof PlanLimitError)) throw error
            await pauseScheduledForPlanLimit(campaign, owner, error.message, now)
            return result
        }
        const moved = (await Campaign.findOneAndUpdate(
            { _id: campaign._id, status: "agendada", "disparo.lease.owner": owner },
            { $set: { status: "em_disparo", "disparo.iniciadoEm": campaign.disparo?.iniciadoEm ?? now, "disparo.atualizadoEm": now } },
            { returnDocument: "after" },
        ).lean()) as ICampaign | null
        if (!moved && reservation) await releaseQuota(reservation)
        campaign = moved ?? campaign
        await publishCampaign(campaign, "em_disparo")
    }
    if (await concludeIfDone(campaign, owner, now)) return result

    const slot = nextSendSlot(now, campaign.agenda.janela)
    if (!slot || slot.getTime() > now.getTime()) {
        await releaseLease(campaign._id, owner)
        return result
    }
    const template = campaign.template ? await findApprovedCompanyTemplate(companyId, number.id, (campaign.template as { templateId: string }).templateId) : null
    if (!template) {
        await pauseCampaign(campaign, owner, "TEMPLATE_DISABLED", null, now)
        return result
    }
    const stored = await WhatsAppNumber.findById(number.id).select({ limiteTier: 1, qualidade: 1 }).lean()
    const limit = messagingTierLimit(stored?.limiteTier ?? null) ?? null
    let quota = limit === null ? Number.POSITIVE_INFINITY : limit - (await templateRecipientsLast24h(number.wabaId, now))
    const aviso = stored?.qualidade === "YELLOW" || stored?.qualidade === "RED" ? { motivo: "QUALITY_YELLOW", mensagem: `Qualidade ${stored.qualidade} na Meta`, em: now } : null
    if (quota <= 0) {
        await releaseLease(campaign._id, owner, { "disparo.limitacao": { motivo: "MESSAGING_LIMIT_REACHED", desde: campaign.disparo?.limitacao?.desde ?? now }, "disparo.aviso": aviso, "disparo.atualizadoEm": now })
        await publishCampaign(campaign, campaign.status)
        return result
    }

    const interval = sendIntervalMs(campaign.agenda.porMinuto)
    let cursor = Math.max(campaign.disparo?.cursorEnvio ? new Date(campaign.disparo.cursorEnvio).getTime() : 0, now.getTime() - MAX_CATCH_UP_MS)
    let base: CampaignMessageBase | null = null
    let limitacao: { motivo: string; desde: Date } | null = null
    let stop = false
    while (!stop && cursor <= now.getTime() && quota > 0 && Date.now() < deadline) {
        const gate = await Campaign.updateOne(
            { _id: campaign._id, companyId: campaign.companyId, status: "em_disparo", "disparo.lease.owner": owner, "disparo.motivoConclusao": { $nin: NUMBER_LOSS_MESSAGES } },
            { $set: { "disparo.lease.ate": new Date(now.getTime() + CAMPAIGN_LEASE_MS) } },
        )
        if (!gate.matchedCount) break
        const recipient = await reserveNext(campaign, now)
        if (!recipient) break
        base ??= await buildCampaignBase(campaign, template.dto)
        const [context] = await loadRecipientContexts(companyId, [recipient])
        if (!context?.celular) {
            await CampaignRecipient.updateOne({ _id: recipient._id }, { $set: { status: "falha", falha: { code: "INVALID_RECIPIENT", motivo: "Contato sem celular", metaCode: null }, "envio.reservadoAte": null } })
            result.falhas += 1
            continue
        }
        const key = recipientKey(campaign._id, recipient)
        const tentativas = recipient.envio?.tentativas ?? 0
        // Antes da chamada ao canal (ZC-90): a resposta do cliente nunca chega antes deste instante.
        const startedAt = clock()
        const sent = await sendOutbound({
            companyId,
            to: channelUserIdOf(context.celular),
            payload: instructionFor(base, context.data),
            idempotencyKey: key,
            messageId: String(recipient._id),
            correlationId: String(campaign._id),
            whatsappNumberId: number.id,
            origem: "campanha",
            templateCategoria: (campaign.template as { categoria?: string } | null)?.categoria ?? null,
        })
        cursor = Math.max(cursor, now.getTime() - MAX_CATCH_UP_MS) + interval
        if (sent.status === "sent") {
            const sentAt = clock()
            const updated = (await CampaignRecipient.findOneAndUpdate(
                { _id: recipient._id, companyId: campaign.companyId, $or: [{ status: "pendente" }, { status: "falha", "falha.code": { $in: [WHATSAPP_NUMBER_INACTIVE, WHATSAPP_NOT_CONFIGURED] } }] },
                { $set: { status: "enviado", falha: null, providerMessageId: sent.providerMessageId, enviadoEm: sentAt, envioIniciadoEm: startedAt, "envio.reservadoAte": null, "envio.tentativas": tentativas + 1, "envio.chave": key } },
                { returnDocument: "after" },
            ).lean()) as ICampaignRecipient | null
            // O webhook pode ter avançado o destinatário antes desta gravação. Não rebaixe o status.
            const recorded = updated ?? (sent.providerMessageId ? await CampaignRecipient.findOne({ _id: recipient._id, companyId: campaign.companyId, providerMessageId: sent.providerMessageId }).lean() : null)
            if (recorded) await applyRecipientSent({ campaign, recipient: recorded, providerMessageId: sent.providerMessageId, texto: renderFor(base, context.data), sentAt })
            result.enviados += 1
            quota -= 1
            limitacao = null
        } else {
            const decision = decideSendFailure(
                { errorCode: sent.errorCode, errorMessage: sent.errorMessage, retryable: sent.retryable, metaCode: await metaCodeOf(campaign.companyId, key), tentativas, sentInCycle: result.enviados > 0 },
                now.getTime(),
            )
            if (decision.kind === "pause") {
                // A chave encerrada não serve mais: ao retomar, o destinatário envia com a próxima.
                await CampaignRecipient.updateOne({ _id: recipient._id }, { $set: { "envio.reservadoAte": null }, $inc: { "envio.seq": 1 } })
                await pauseCampaign(campaign, owner, decision.motivo, decision.mensagem, now)
                return result
            }
            if (decision.kind === "throttle") {
                await CampaignRecipient.updateOne({ _id: recipient._id }, { $set: { "envio.reservadoAte": null } })
                limitacao = { motivo: decision.motivo, desde: campaign.disparo?.limitacao?.desde ?? now }
                cursor = now.getTime() + 60_000
                stop = true
            } else if (decision.kind === "retry") {
                await CampaignRecipient.updateOne(
                    { _id: recipient._id },
                    { $set: { "envio.reservadoAte": null, "envio.tentativas": decision.tentativas, "envio.proximaTentativaEm": new Date(decision.proximaEm) }, $inc: { "envio.seq": 1 } },
                )
            } else {
                await CampaignRecipient.updateOne(
                    { _id: recipient._id, status: "pendente" },
                    { $set: { status: "falha", falha: { code: sent.errorCode, motivo: sent.errorMessage, metaCode: await metaCodeOf(campaign.companyId, key) }, "envio.reservadoAte": null, "envio.tentativas": decision.tentativas } },
                )
                result.falhas += 1
            }
        }
        now = clock()
    }
    if (quota <= 0 && !limitacao) limitacao = { motivo: "MESSAGING_LIMIT_REACHED", desde: now }
    if (await concludeIfDone(campaign, owner, now)) return result
    await releaseLease(campaign._id, owner, { "disparo.cursorEnvio": new Date(cursor), "disparo.limitacao": limitacao, "disparo.aviso": aviso, "disparo.atualizadoEm": now })
    if (result.enviados || result.falhas || limitacao) await publishCampaign(campaign, campaign.status)
    if (result.enviados || result.falhas) log.info({ campaignId: String(campaign._id), ...result }, "[campaigns] Ciclo de disparo")
    return result
}

export async function runCampaignDispatchTick(options: DispatchTickOptions): Promise<DispatchTickResult> {
    const clock = options.now ?? (() => new Date())
    const owner = options.owner ?? INSTANCE_ID
    const deadline = Date.now() + options.budgetMs
    await dbConnect()
    const now = clock()
    const due = await Campaign.find({
        $and: [{ $or: [
            { status: { $in: ["agendada", "em_disparo"] }, "agenda.inicio": { $lte: now } },
            { status: { $in: DISPATCHING_STATUSES }, "disparo.motivoConclusao": { $in: NUMBER_LOSS_MESSAGES } },
        ] }],
        $or: [{ "disparo.lease": null }, { "disparo.lease.ate": { $lt: now } }, { "disparo.lease.owner": owner }],
    })
        .select({ _id: 1 })
        .sort({ "disparo.atualizadoEm": 1 })
        .limit(MAX_CAMPAIGNS_PER_TICK)
        .lean()
    const total: DispatchTickResult = { campanhas: 0, enviados: 0, falhas: 0 }
    for (const { _id } of due) {
        if (Date.now() >= deadline) break
        const leased = await acquireLease(_id, owner, clock())
        if (!leased) continue
        total.campanhas += 1
        try {
            const outcome = await processCampaign(leased, owner, deadline, clock)
            total.enviados += outcome.enviados
            total.falhas += outcome.falhas
        } catch (error) {
            logger.error({ err: error, companyId: String(leased.companyId), campaignId: String(_id) }, "[campaigns] Falha no ciclo de disparo")
            await releaseLease(_id, owner).catch(() => undefined)
        }
    }
    return total
}
