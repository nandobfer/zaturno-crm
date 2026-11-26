import { createHash } from "crypto"
import { Types } from "mongoose"
import { WhatsAppSendAttempt, type ISendAttemptResult, type IWhatsAppSendAttempt } from "@/lib/db/models/WhatsAppSendAttempt"

/**
 * Idempotência de `sendOutbound` por `(companyId, idempotencyKey)` — cópia do `IdempotencyService`
 * do orquestrador antigo (EVO-06):
 * - primeira chamada insere `in_progress` com lease e executa;
 * - chave `completed` com o mesmo conteúdo devolve o resultado guardado (não envia de novo);
 * - conteúdo diferente com a mesma chave: conflito, não repetível;
 * - `in_progress` com lease válido: em andamento (repetível);
 * - lease vencido (queda no meio, ou falha repetível liberada): a chave é retomada e a tentativa conta.
 */

export const SEND_LEASE_MS = 60_000
export const SEND_RETENTION_MS = 7 * 24 * 60 * 60 * 1000

/** O número de envio entra no hash: retomar a chave por outro número vira conflito, nunca um envio pelo novo. */
export function requestHashOf(to: string, payload: unknown, numberId?: string): string {
    const canonical = (value: unknown): unknown => {
        if (Array.isArray(value)) return value.map(canonical)
        if (value && typeof value === "object") {
            return Object.fromEntries(
                Object.keys(value as Record<string, unknown>)
                    .sort()
                    .map((key) => [key, canonical((value as Record<string, unknown>)[key])]),
            )
        }
        return value
    }
    return createHash("sha256").update(JSON.stringify(canonical(numberId ? { to, payload, numberId } : { to, payload }))).digest("hex")
}

export interface BeginAttemptInput {
    companyId: string
    idempotencyKey: string
    messageId: string
    correlationId?: string
    to: string
    payload: { type: string }
    /** Meta: o Phone number ID; WhatsApp Web (ZC-47): `web:{instanceId}`. */
    phoneNumberId: string
    /** Só na Meta (cota de templates por WABA). */
    wabaId: string | null
    numberId?: string
}

export type BeginAttempt =
    | { kind: "run"; attemptId: Types.ObjectId; tentativas: number }
    | { kind: "done"; result: ISendAttemptResult }
    | { kind: "in_progress" }
    | { kind: "conflict" }

const isDuplicate = (error: unknown) => (error as { code?: number })?.code === 11000

export async function beginAttempt(input: BeginAttemptInput, now = new Date()): Promise<BeginAttempt> {
    const companyId = new Types.ObjectId(input.companyId)
    const requestHash = requestHashOf(input.to, input.payload, input.numberId)
    const leaseUntil = new Date(now.getTime() + SEND_LEASE_MS)
    try {
        const created = await WhatsAppSendAttempt.create({
            companyId,
            idempotencyKey: input.idempotencyKey,
            messageId: input.messageId,
            correlationId: input.correlationId ?? null,
            requestHash,
            state: "in_progress",
            leaseUntil,
            to: input.to,
            phoneNumberId: input.phoneNumberId,
            wabaId: input.wabaId,
            payloadType: input.payload.type,
            template: input.payload.type === "template",
            result: null,
            tentativas: 1,
            purgeAt: new Date(now.getTime() + SEND_RETENTION_MS),
        })
        return { kind: "run", attemptId: created._id, tentativas: 1 }
    } catch (error) {
        if (!isDuplicate(error)) throw error
    }
    const existing = (await WhatsAppSendAttempt.findOne({ companyId, idempotencyKey: input.idempotencyKey }).lean()) as IWhatsAppSendAttempt | null
    if (!existing) return { kind: "in_progress" }
    // Tentativa gravada antes do número entrar no hash: vale o hash antigo, desde que pelo mesmo número.
    const legacyMatch = existing.requestHash === requestHashOf(input.to, input.payload) && existing.phoneNumberId === input.phoneNumberId
    if (existing.requestHash !== requestHash && !legacyMatch) return { kind: "conflict" }
    if (existing.state === "completed" && existing.result) return { kind: "done", result: existing.result }
    if (existing.leaseUntil && existing.leaseUntil.getTime() > now.getTime()) return { kind: "in_progress" }
    const taken = (await WhatsAppSendAttempt.findOneAndUpdate(
        { _id: existing._id, state: "in_progress", leaseUntil: existing.leaseUntil },
        { $set: { leaseUntil, phoneNumberId: input.phoneNumberId, wabaId: input.wabaId }, $inc: { tentativas: 1 } },
        { returnDocument: "after" },
    ).lean()) as IWhatsAppSendAttempt | null
    return taken ? { kind: "run", attemptId: taken._id, tentativas: taken.tentativas } : { kind: "in_progress" }
}

/** Grava o resultado: definitivo (`completed`) ou falha repetível (libera a chave para a próxima tentativa). */
export async function finishAttempt(attemptId: Types.ObjectId, result: ISendAttemptResult): Promise<void> {
    const releasable = result.status === "failed" && result.retryable === true
    await WhatsAppSendAttempt.updateOne(
        { _id: attemptId },
        { $set: releasable ? { result, leaseUntil: new Date(0) } : { result, state: "completed", leaseUntil: null } },
    )
}

/** Destinatários distintos de template nas últimas 24 h numa WABA (cota de mensagens da Meta). */
export async function templateRecipientsLast24h(wabaId: string, now = new Date()): Promise<number> {
    const since = new Date(now.getTime() - 24 * 60 * 60 * 1000)
    const rows = await WhatsAppSendAttempt.distinct("to", { wabaId, template: true, createdAt: { $gte: since }, "result.status": "sent" })
    return rows.length
}
