import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Message, type IMessage, type MessageStatus } from "@/lib/db/models/Message"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { WhatsAppSendAttempt } from "@/lib/db/models/WhatsAppSendAttempt"
import { integrationDebug } from "@/lib/integrations/debug"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { publishToConversation, recordConversationEvent } from "@/features/conversations/services/conversation-events"
import { applyProposalDeliveryStatus } from "@/features/proposals/services/proposal-send-service"
import { applyQuoteDeliveryStatus } from "@/features/funnel/services/quote-send-service"
import { classifyMetaFailure, failureMessage } from "../meta/failure-classifier"
import { applySentStatus } from "../sent/record-sent"
import type { StatusEvent } from "../meta/webhook-parser"

/**
 * Status de entrega do webhook da Meta (`sent`, `delivered`, `read`, `failed`) — cópia do
 * `message-status-service` do CRM antigo. Localiza a mensagem enviada pelo CRM (`canalMessageId` =
 * wamid) nas empresas do número que enviou e avança o status SÓ PARA FRENTE, de forma atômica:
 * enviando → enviada → entregue → lida; `falha` a partir de enviando/enviada/entregue, final.
 * Evento fora de ordem ou repetido não muda nada; status de mensagem desconhecida é ignorado (sem
 * erro para a Meta). Mensagem de proposta/cotação e destinatário de campanha acompanham.
 */

type TrackedStatus = "enviada" | "entregue" | "lida" | "falha"

const STATUS_MAP: Record<string, TrackedStatus | undefined> = { sent: "enviada", delivered: "entregue", read: "lida", failed: "falha" }

/** Status de onde se pode chegar a cada destino (só avança). */
export const ADVANCES_FROM: Record<TrackedStatus, MessageStatus[]> = {
    enviada: ["enviando"],
    entregue: ["enviando", "enviada"],
    lida: ["enviando", "enviada", "entregue"],
    falha: ["enviando", "enviada", "entregue"],
}

/** Mesma regra para o destinatário da campanha. */
const RECIPIENT_FROM: Record<TrackedStatus, string[]> = {
    enviada: ["pendente"],
    entregue: ["pendente", "enviado"],
    lida: ["pendente", "enviado", "entregue"],
    falha: ["pendente", "enviado", "entregue"],
}
const RECIPIENT_TO: Record<TrackedStatus, string> = { enviada: "enviado", entregue: "entregue", lida: "lida", falha: "falha" }

export type StatusOutcome = "updated" | "unchanged" | "not_found" | "ignored"

const dbg = integrationDebug("meta")

/** O aceite pode ter sido persistido antes de o motor vincular o identificador ao destinatário. */
async function linkAcceptedRecipient(companyId: Types.ObjectId, event: StatusEvent): Promise<{ recipientId: string; sentAt: Date } | null> {
    const attempt = await WhatsAppSendAttempt.findOne({
        companyId, phoneNumberId: event.phoneNumberId, state: "completed", "result.status": "sent", "result.providerMessageId": event.id,
        idempotencyKey: /^campaign:/,
    }).select({ idempotencyKey: 1, updatedAt: 1, result: 1 }).lean()
    const key = attempt && /^campaign:([0-9a-f]{24}):([0-9a-f]{24}):(\d+)$/.exec(attempt.idempotencyKey)
    if (!attempt || !key) return null
    const [, campaignId, recipientId, seq] = key
    const linked = await CampaignRecipient.updateOne(
        { companyId, campaignId, _id: recipientId, providerMessageId: null, status: "pendente", "envio.seq": Number(seq) },
        { $set: { providerMessageId: event.id, enviadoEm: attempt.updatedAt, envioIniciadoEm: attempt.result?.chamadaEm ?? null, envioAceitoEm: attempt.result?.aceitoEm ?? null, "envio.chave": attempt.idempotencyKey, "envio.reservadoAte": null } },
    )
    return linked.modifiedCount ? { recipientId: recipientId!, sentAt: attempt.updatedAt } : null
}

async function applyToRecipient(companyId: Types.ObjectId, event: StatusEvent, next: TrackedStatus, failure: ReturnType<typeof classifyMetaFailure> | null): Promise<{ updated: boolean; recovered: boolean }> {
    const $set: Record<string, unknown> = { status: RECIPIENT_TO[next] }
    if (next === "entregue") $set.entregueEm = event.timestamp
    if (next === "lida") $set.lidaEm = event.timestamp
    if (failure) $set.falha = { code: failure.code, motivo: failureMessage(failure), metaCode: failure.metaCode ?? null, metaTitle: failure.metaTitle ?? null }
    const filter: Record<string, unknown> = { companyId, providerMessageId: event.id, status: { $in: RECIPIENT_FROM[next] } }
    const advance = () => CampaignRecipient.findOneAndUpdate(filter, { $set }, { returnDocument: "after" }).lean()
    let recipient = await advance()
    let linked: { recipientId: string; sentAt: Date } | null = null
    if (!recipient && !(await CampaignRecipient.exists({ companyId, providerMessageId: event.id }))) {
        linked = await linkAcceptedRecipient(companyId, event)
        recipient = await advance()
    }
    // Cobrança da Meta (ZC-37, custo real): o primeiro status com `pricing` vale, mesmo fora de ordem (sem filtro de status).
    if (event.pricing) {
        await CampaignRecipient.updateOne(
            { companyId, providerMessageId: event.id, cobranca: null },
            { $set: { cobranca: { categoria: event.pricing.category ? event.pricing.category.toUpperCase() : null, cobravel: event.pricing.billable, tipo: event.pricing.type } } },
        )
    }
    if (recipient) await publishCompanyEvent({ companyId: String(companyId), filialId: null, event: "campaign-updated", payload: { campaignId: String(recipient.campaignId) } })
    // O motor não verá mais este destinatário (deixou de estar pendente): a conversa e o lead são registrados aqui.
    let recovered = false
    if (linked) {
        const { recipientId, sentAt } = linked
        const { completeAcceptedRecipient } = await import("@/features/campaigns/dispatch/accepted-recipient")
        recovered = await completeAcceptedRecipient(companyId, recipientId, event.id, sentAt).then(
            () => true,
            (error: unknown) => {
                loggerFor({ companyId: String(companyId) }).error({ err: error, recipientId }, "[whatsapp] Falha ao registrar o envio recuperado da campanha")
                return false
            },
        )
    }
    return { updated: Boolean(recipient), recovered }
}

export async function applyStatusEvent(event: StatusEvent): Promise<StatusOutcome> {
    const next = STATUS_MAP[event.status]
    if (!next) return "ignored"
    await dbConnect()
    const companies = (await WhatsAppNumber.find({ phoneNumberId: event.phoneNumberId }).select({ companyId: 1 }).lean()).map((row) => row.companyId)
    if (companies.length === 0) return "not_found"
    const failure = next === "falha" ? classifyMetaFailure(event.errors[0] ? { ...event.errors[0], httpStatus: 400 } : undefined) : null
    // Registro de custo (ZC-45): status e cobrança da mensagem em todas as empresas do número.
    await applySentStatus(companies, event, next).catch((error: unknown) => dbg.error("Status do registro de custo não aplicado", error, { id: event.id }))
    const findMessage = async () => (await Message.findOne({ companyId: { $in: companies }, canalMessageId: event.id, direcao: "saida" }).lean()) as IMessage | null
    let message = await findMessage()
    let recipientUpdated = false
    let recovered = false
    for (const companyId of companies) {
        const outcome = await applyToRecipient(companyId, event, next, failure)
        recipientUpdated = outcome.updated || recipientUpdated
        recovered = outcome.recovered || recovered
    }
    // Envio recuperado: a mensagem acabou de nascer `enviada` na conversa; este mesmo evento a leva ao status do destinatário.
    if (!message && recovered) message = await findMessage()
    if (!message) {
        if (!recipientUpdated) dbg.info(`Status "${event.status}" de mensagem desconhecida ignorado`)
        return recipientUpdated ? "updated" : "not_found"
    }
    const outcome = await advanceMessage(message, next, failure ? { code: failure.code, message: failureMessage(failure), retryable: failure.retryable, metaCode: failure.metaCode ?? null } : null)
    return outcome === "unchanged" && recipientUpdated ? "updated" : outcome
}

/**
 * Avança o status de uma mensagem enviada pelo CRM (só para frente) e acompanha proposta e cotação. Núcleo comum ao
 * webhook da Meta e ao do WhatsApp Web (ZC-47).
 */
async function advanceMessage(message: IMessage, next: TrackedStatus, erro: { code: string; message: string; retryable: boolean; metaCode: number | null } | null): Promise<StatusOutcome> {
    const $set: Record<string, unknown> = { status: next }
    if (erro) $set.erro = erro
    const updated = (await Message.findOneAndUpdate({ _id: message._id, companyId: message.companyId, status: { $in: ADVANCES_FROM[next] } }, { $set }, { returnDocument: "after" }).lean()) as IMessage | null
    if (!updated) return "unchanged"

    const log = loggerFor({ companyId: String(updated.companyId) })
    await publishToConversation({ _id: updated.conversationId, companyId: updated.companyId }, "message-status", { messageId: String(updated._id), status: updated.status })
    await applyProposalDeliveryStatus(updated).catch((error: unknown) => log.warn({ err: error }, "[whatsapp] Status da proposta não aplicado"))
    await applyQuoteDeliveryStatus(updated).catch((error: unknown) => log.warn({ err: error }, "[whatsapp] Status da cotação não aplicado"))
    if (erro) {
        await recordConversationEvent({ companyId: updated.companyId, conversationId: updated.conversationId, tipo: "falha_envio", dados: { messageId: String(updated._id), motivo: erro.message } })
        log.warn({ messageId: String(updated._id), code: erro.code, metaCode: erro.metaCode }, "[whatsapp] Falha de entrega informada pelo canal")
    }
    return "updated"
}

/** Status de uma mensagem enviada por uma instância de WhatsApp Web (`MESSAGES_UPDATE`), só na empresa da instância. */
export async function applyMessageStatus(companyId: Types.ObjectId | string, canalMessageId: string, next: "enviada" | "entregue" | "lida"): Promise<StatusOutcome> {
    await dbConnect()
    const message = (await Message.findOne({ companyId: new Types.ObjectId(String(companyId)), canalMessageId, direcao: "saida" }).lean()) as IMessage | null
    if (!message) return "not_found"
    return advanceMessage(message, next, null)
}
