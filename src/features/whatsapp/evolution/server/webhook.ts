import { createHash, timingSafeEqual } from "node:crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { Company } from "@/lib/db/models/Company"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { WhatsAppSendAttempt } from "@/lib/db/models/WhatsAppSendAttempt"
import { WhatsAppWebInstance, WhatsAppWebSeenEvent, type IWhatsAppWebInstance } from "@/lib/db/models/WhatsAppWebInstance"
import { loggerFor } from "@/lib/logger"
import { canonicalizeChannelNumber } from "@/features/clients/utils/phone"
import { messagePreviewText, previewKind } from "@/features/conversations/utils/message-text"
import { publishConversationUpdated, publishToConversation } from "@/features/conversations/services/conversation-events"
import { deliverInbound, type InboundTarget } from "../../inbound/inbound-service"
import { routeInboundInCompany } from "../../inbound/routing"
import { normalizeWebInbound } from "../../inbound/web-normalizer"
import type { NormalizedInbound } from "../../inbound/normalizer"
import { FROM_ME_SETTLE_MS, isPersonJid, jidNumber, STATUS_BROADCAST_JID } from "../constants"
import { evolutionWebhookBodySchema, type EvolutionWebhookBody } from "../evolution-dto"
import { parseEvolutionMessage, type ParsedMessage } from "../message"
import { markWebMessageRead } from "../read-receipt"
import { connectionOf, messagesOf, normalizeEventName, qrOf, statusUpdatesOf } from "../webhook-parse"
import { applyConnectionUpdate, patchInstance, publishInstance } from "./instances"

/**
 * Webhook de entrada do WhatsApp Web (ZC-47), adaptado do Opex (`server/webhook.ts`) para uma rota por instância
 * (`/api/webhooks/whatsapp-web/{instanceId}`), autenticada SÓ pelo segredo da instância no header. Instância
 * inexistente ou excluída: 200 e descarte. Desativada: conexão e QR continuam atualizando; mensagens são descartadas.
 * Mensagem repetida (mesmo id) é descartada. Grupos, status e canais nunca entram. O `apikey` que a Evolution manda no
 * corpo nunca é logado nem gravado.
 */

export type WebhookAuth =
    | { kind: "ok"; instance: IWhatsAppWebInstance; body: EvolutionWebhookBody }
    | { kind: "ignored"; reason: string }
    | { kind: "rejected"; status: 400 | 401; reason: string }

const digest = (value: string) => createHash("sha256").update(value).digest()

export function secretMatches(received: string | null, expected: string | null | undefined): boolean {
    if (!received || !expected) return false
    return timingSafeEqual(digest(received), digest(expected))
}

export async function authenticateWhatsAppWebWebhook(instanceId: string, raw: string, secretHeader: string | null): Promise<WebhookAuth> {
    if (!Types.ObjectId.isValid(instanceId)) return { kind: "ignored", reason: "instância desconhecida" }
    await dbConnect()
    const instance = (await WhatsAppWebInstance.findById(instanceId).lean()) as IWhatsAppWebInstance | null
    if (!instance || instance.removidaEm || !instance.webhookSecret) return { kind: "ignored", reason: "instância inexistente ou excluída" }
    let expected: string | null = null
    try {
        expected = decryptSecret(instance.webhookSecret)
    } catch {
        expected = null
    }
    if (!secretMatches(secretHeader, expected)) return { kind: "rejected", status: 401, reason: "segredo ausente ou inválido" }
    let json: unknown
    try {
        json = JSON.parse(raw)
    } catch {
        return { kind: "rejected", status: 400, reason: "corpo não é JSON" }
    }
    const parsed = evolutionWebhookBodySchema.safeParse(json)
    if (!parsed.success) return { kind: "rejected", status: 400, reason: "corpo fora do formato da Evolution" }
    return { kind: "ok", instance, body: parsed.data }
}

/** Marca o id como visto; `false` se já tinha chegado (repetição). */
export async function markSeen(id: string): Promise<boolean> {
    try {
        await WhatsAppWebSeenEvent.create({ _id: id, receivedAt: new Date() })
        return true
    } catch (error) {
        if ((error as { code?: number }).code === 11000) return false
        throw error
    }
}

/** Desfaz a marca de "visto" para que um reenvio da mesma mensagem seja processado de novo. */
export async function unmarkSeen(id: string): Promise<void> {
    await WhatsAppWebSeenEvent.deleteOne({ _id: id })
}

/** Alvo de recebimento da instância (mesmo fluxo da Meta, sem janela de 24 h). `sender` = telefone conectado, segundo o evento: o do cadastro não serve, porque pode ainda ser o anterior. */
export function webInboundTarget(instance: IWhatsAppWebInstance, celular: string, sender?: string | null): InboundTarget {
    return {
        companyId: instance.companyId,
        numberId: instance._id,
        canal: "web",
        channelRef: `web:${String(instance._id)}`,
        telefone: sender && isPersonJid(sender) ? jidNumber(sender) : null,
        confirmacaoLeitura: instance.confirmacaoLeitura ?? "nao_enviar",
        markRead: async (channelMessageId) => {
            await markWebMessageRead(instance, celular, channelMessageId, instance.digitando === true)
        },
        criaLeads: instance.criaLeads !== false,
        downloadMedia: true,
    }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** A mensagem `fromMe` saiu pelo CRM (eco do próprio envio)? */
async function sentByCrm(instance: IWhatsAppWebInstance, messageId: string): Promise<boolean> {
    if (await Message.exists({ companyId: instance.companyId, canalMessageId: messageId })) return true
    return (await WhatsAppSendAttempt.exists({ companyId: instance.companyId, phoneNumberId: `web:${String(instance._id)}`, "result.providerMessageId": messageId })) !== null
}

/**
 * Mensagem enviada direto pelo celular (ou pelo WhatsApp Web oficial): entra na conversa como enviada pela empresa,
 * com a marca "Enviada pelo celular", e conta como resposta humana (regra R4 da instância ou, com "Parar de responder
 * quando uma pessoa responder" ligado no Agente Atendente, a passagem da empresa — ZC-51). O eco dos envios do CRM é
 * reconhecido e ignorado (espera curta antes de decidir, como o Opex).
 */
export async function recordPhoneMessage(instance: IWhatsAppWebInstance, parsed: ParsedMessage, inbound: NormalizedInbound, options: { settleMs?: number } = {}): Promise<"registrada" | "eco" | "ignorada"> {
    if (inbound.reaction) return "ignorada"
    if (await sentByCrm(instance, parsed.id)) return "eco"
    await sleep(options.settleMs ?? FROM_ME_SETTLE_MS)
    if (await sentByCrm(instance, parsed.id)) return "eco"
    const companyId = String(instance.companyId)
    const celular = canonicalizeChannelNumber(jidNumber(parsed.chatJid))
    const { conversation } = await routeInboundInCompany({ companyId: instance.companyId, celular, displayName: null, phoneNumberId: `web:${String(instance._id)}`, whatsappNumberId: instance._id })
    let message: IMessage
    try {
        message = (
            await Message.create({
                companyId: instance.companyId,
                conversationId: conversation._id,
                direcao: "saida",
                autor: "usuario",
                userId: null,
                enviadaPeloCelular: true,
                tipo: inbound.tipo,
                conteudo: inbound.conteudo,
                status: "enviada",
                canalMessageId: parsed.id,
                enviadaEm: inbound.receivedAt,
                whatsappNumberId: instance._id,
            })
        ).toObject() as IMessage
    } catch (error) {
        if ((error as { code?: number }).code === 11000) return "eco"
        throw error
    }
    await Conversation.updateOne(
        { _id: conversation._id },
        {
            $set: {
                ultimaMensagemEm: inbound.receivedAt,
                ultimaMensagemPrevia: messagePreviewText(inbound.tipo, inbound.conteudo).slice(0, 140),
                ultimaMensagemTipo: previewKind(inbound.tipo, inbound.conteudo),
                vez: "cliente",
                ultimoOutboundEm: inbound.receivedAt,
                primeiraRespostaPendenteDesde: null,
                updatedAt: new Date(),
            },
        },
    )
    const { onPhoneReply } = await import("@/features/sales-agent/services/session-service")
    await onPhoneReply(companyId, conversation._id, { modo: instance.respostaCelular?.modo ?? "passar_vendedor", minutos: instance.respostaCelular?.minutos ?? 30 })
    const updated = (await Conversation.findById(conversation._id).lean()) as IConversation
    await publishToConversation(updated, "message-created", { conversationId: String(updated._id), messageId: String(message._id) })
    await publishConversationUpdated(updated)
    loggerFor({ companyId }).info({ conversationId: String(updated._id), instanceId: String(instance._id) }, "[whatsapp-web] Mensagem enviada pelo celular")
    return "registrada"
}

async function companyActive(companyId: Types.ObjectId): Promise<boolean> {
    return (await Company.exists({ _id: companyId, ativa: true })) !== null
}

async function handleMessages(instance: IWhatsAppWebInstance, data: unknown, sender?: string | null): Promise<string> {
    if (instance.ativo === false) return "Mensagens descartadas: instância desativada"
    if (!(await companyActive(instance.companyId))) return "Mensagens descartadas: empresa inativa"
    let entregues = 0
    for (const raw of messagesOf(data)) {
        if (raw.key.remoteJid === STATUS_BROADCAST_JID) continue
        const parsed = parseEvolutionMessage(raw)
        const inbound = normalizeWebInbound(parsed)
        if (!inbound) continue
        const seenId = `${String(instance._id)}:${parsed.id}`
        if (!(await markSeen(seenId))) continue
        try {
            if (parsed.fromMe) {
                if ((await recordPhoneMessage(instance, parsed, inbound)) === "registrada") entregues += 1
                continue
            }
            const outcome = await deliverInbound(webInboundTarget(instance, jidNumber(parsed.chatJid), sender), { from: jidNumber(parsed.chatJid), displayName: parsed.pushName }, inbound)
            if (outcome === "processada") entregues += 1
        } catch (error) {
            // Falha no processamento: a mensagem não pode ficar marcada como vista (perderíamos o reenvio por 7 dias). O
            // índice único `{ companyId, canalMessageId }` da mensagem segue impedindo duplicata se parte já tiver sido gravada.
            await unmarkSeen(seenId).catch(() => undefined)
            throw error
        }
    }
    return `${entregues} mensagem(ns) nova(s)`
}

async function handleStatuses(instance: IWhatsAppWebInstance, data: unknown): Promise<string> {
    const { applyMessageStatus } = await import("../../status/message-status-service")
    let updated = 0
    for (const update of statusUpdatesOf(data)) {
        if (!update.fromMe) continue
        if ((await applyMessageStatus(instance.companyId, update.messageId, update.status)) === "updated") updated += 1
    }
    return `${updated} situação(ões) atualizada(s)`
}

async function handleQr(instance: IWhatsAppWebInstance, data: unknown): Promise<string | null> {
    const qr = qrOf(data)
    const id = String(instance._id)
    if (qr?.limitReached) {
        await patchInstance(instance._id, { state: "close", qr: null, qrLimitReached: true })
        await publishInstance(String(instance.companyId), id, "qrcode")
        return "Limite de QR codes atingido"
    }
    if (!qr) return null
    const current = (await WhatsAppWebInstance.findById(instance._id).select({ qr: 1 }).lean()) as Pick<IWhatsAppWebInstance, "qr"> | null
    await patchInstance(instance._id, {
        state: "connecting",
        qr: {
            mode: current?.qr?.mode ?? (qr.pairingCode ? "pairing" : "qr"),
            base64: qr.base64,
            code: qr.code,
            pairingCode: qr.pairingCode ?? current?.qr?.pairingCode ?? null,
            count: (current?.qr?.count ?? 0) + 1,
            generatedAt: new Date(),
        },
    })
    await publishInstance(String(instance.companyId), id, "qrcode")
    return "QR code renovado"
}

/** Processa o evento (depois da resposta 200). Nunca lança: a falha fica no `lastEvent` e no log. */
export async function processWhatsAppWebEvent(instance: IWhatsAppWebInstance, body: EvolutionWebhookBody): Promise<void> {
    const event = normalizeEventName(body.event)
    const log = loggerFor({ companyId: String(instance.companyId) })
    let ok = true
    let message: string | null = null
    try {
        if (event === "CONNECTION_UPDATE") {
            const update = connectionOf(body.data)
            if (update) {
                await applyConnectionUpdate(instance, update)
                message = `Conexão: ${update.state}`
            }
        } else if (event === "QRCODE_UPDATED") {
            message = await handleQr(instance, body.data)
        } else if (event === "MESSAGES_UPSERT") {
            message = await handleMessages(instance, body.data, body.sender)
        } else if (event === "MESSAGES_UPDATE") {
            message = await handleStatuses(instance, body.data)
        } else {
            message = "Evento registrado"
        }
    } catch (error) {
        ok = false
        message = "Falha ao processar o evento"
        log.error({ err: error, instanceId: String(instance._id), event }, "[whatsapp-web] Falha ao processar evento do webhook")
    }
    await patchInstance(instance._id, { lastEvent: { at: new Date(), event, ok, message } })
}
