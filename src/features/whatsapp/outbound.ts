import { loggerFor } from "@/lib/logger"
import { measureSend } from "@/lib/analytics/metrics"
import { integrationDebug } from "@/lib/integrations/debug"
import { WHATSAPP_NOT_CONFIGURED, WHATSAPP_NOT_CONFIGURED_MESSAGE, WHATSAPP_NUMBER_INACTIVE, WHATSAPP_NUMBER_INACTIVE_MESSAGE } from "./constants"
import type { SendOrigin } from "./costs/constants"
import type { IWhatsAppWebInstance } from "@/lib/db/models/WhatsAppWebInstance"
import { WHATSAPP_WEB_DISCONNECTED, WHATSAPP_WEB_DISCONNECTED_MESSAGE } from "./evolution/constants"

/**
 * Ponto único de envio de mensagens pelo WhatsApp (canal próprio na Meta — WhatsApp Cloud API).
 * Nenhuma função de negócio escolhe canal: o envio informa QUAL número da empresa usa (o da conversa,
 * o da campanha ou o configurado no envio, ZC-37) e `sendOutbound` resolve as credenciais dele e chama
 * o adapter Meta. Nunca lança.
 *
 * - Sem empresa, número inexistente ou de outra empresa → `failed` `WHATSAPP_NOT_CONFIGURED`.
 * - Número desativado → `failed` `WHATSAPP_NUMBER_INACTIVE` (não repetível).
 * - Idempotência por `(companyId, idempotencyKey)`: a mesma chave não chega duas vezes ao
 *   destinatário e devolve o resultado guardado; cada tentativa fica em `whatsapp_send_attempts`.
 * - Erro da Meta → `{ errorCode, errorMessage, retryable }`; credencial inválida (190) marca o
 *   número como "Credenciais inválidas" (não repetível); limite de taxa é repetível.
 * - Limites de gasto (ZC-45): a guarda confere a origem e o tipo do envio contra a ação efetiva do número/empresa;
 *   recusado → `failed` `WHATSAPP_SPEND_LIMIT` ou `PLAN_LIMIT_REACHED` (não repetível). Reação nunca é bloqueada.
 * - Cada envio aceito pela Meta entra no registro de custos (`whatsapp_sent_messages`) com a origem.
 * - WhatsApp Web (ZC-47): o `whatsappNumberId` pode ser uma instância (`whatsapp_web_instances`); o envio vai ao
 *   adaptador da Evolution (`evolution/send.ts`). Instância removida → `WHATSAPP_NOT_CONFIGURED`; desativada →
 *   `WHATSAPP_NUMBER_INACTIVE`; desconectada → `WHATSAPP_WEB_DISCONNECTED` (não repetível). R2 (dono, 25/11/2026): sem
 *   guarda de gasto e sem registro de custos (não há custo da Meta).
 */

export { WHATSAPP_NOT_CONFIGURED } from "./constants"
import type { ISendAttemptResult } from "@/lib/db/models/WhatsAppSendAttempt"

type ReplyTo = { replyToMessageId?: string }

type MediaHeader =
    | { type: "text"; text: string }
    | { type: "image" | "video"; link: string }
    | { type: "document"; link: string; fileName?: string }

interface OutboundContact {
    name: { formattedName: string; firstName?: string; lastName?: string }
    phones?: Array<{ phone: string; type?: string; waId?: string }>
    emails?: Array<{ email: string; type?: string }>
    addresses?: Array<{ street?: string; city?: string; state?: string; zip?: string; country?: string; countryCode?: string; type?: string }>
    organization?: { company?: string; department?: string; title?: string }
    urls?: Array<{ url: string; type?: string }>
}

/** Instrução de envio (texto, template, mídia, interativos, localização, contatos e reação). */
export type OutboundInstruction =
    | ({ type: "text"; text: string; previewUrl?: boolean } & ReplyTo)
    | ({
          type: "template"
          templateName: string
          parameters: Record<string, string>
          headerParameters?: Record<string, string>
          language?: string
          headerMedia?: { type: "image" | "video" | "document"; link: string; fileName?: string }
          buttonParameters?: Array<{ index: number; subType: "url" | "copy_code" | "quick_reply"; value: string }>
      } & ReplyTo)
    | ({
          type: "media"
          mediaType: "image" | "audio" | "video" | "document" | "sticker" | "other"
          mimeType: string
          fileName?: string
          referenceUrl: string
          caption?: string
      } & ReplyTo)
    | ({
          type: "interactive_buttons"
          body: string
          buttons: Array<{ id: string; title: string }>
          listButtonLabel?: string
          header?: MediaHeader
          footer?: string
      } & ReplyTo)
    | ({
          type: "interactive_list"
          body: string
          buttonText: string
          sections: Array<{ title?: string; rows: Array<{ id: string; title: string; description?: string }> }>
          header?: { type: "text"; text: string }
          footer?: string
      } & ReplyTo)
    | ({ type: "interactive_cta_url"; body: string; buttonText: string; url: string; header?: MediaHeader; footer?: string } & ReplyTo)
    | ({ type: "location_request"; body: string } & ReplyTo)
    | ({ type: "location"; latitude: number; longitude: number; name?: string; address?: string } & ReplyTo)
    | ({ type: "contacts"; contacts: OutboundContact[] } & ReplyTo)
    | { type: "reaction"; targetMessageId: string; emoji: string }

export interface OutboundSendInput {
    /** Número normalizado do destinatário (apenas dígitos). */
    to: string
    payload: OutboundInstruction
    /** Chave única por tentativa (reenvio usa nova chave). */
    idempotencyKey: string
    /** Id da mensagem no CRM (correlação). */
    messageId: string
    correlationId?: string
    /** Empresa que envia. */
    companyId?: string
    /** Número da empresa que envia (`whatsapp_numbers._id`). */
    whatsappNumberId: string | null
    /** Origem do envio (ZC-45): base do consumo por origem e da guarda dos limites de gasto. Obrigatória. */
    origem: SendOrigin
    /** Categoria do template já conhecida (campanha); sem ela, vem da cópia local dos templates. */
    templateCategoria?: string | null
}

export type OutboundSendResult =
    | {
          status: "sent"
          providerMessageId: string | null
          outboundMessageId?: string | null
          /** ZC-90: imediatamente antes da chamada ao canal e logo depois do aceite (os originais, na mesma chave). */
          chamadaEm?: Date | null
          aceitoEm?: Date | null
      }
    | { status: "failed"; errorCode: string; errorMessage: string; retryable: boolean }

/** Resultado guardado da chave (a mesma chave devolve o resultado e os horários originais do aceite). */
function storedResult(result: ISendAttemptResult): OutboundSendResult {
    return result.status === "sent"
        ? { status: "sent", providerMessageId: result.providerMessageId ?? null, chamadaEm: result.chamadaEm ?? null, aceitoEm: result.aceitoEm ?? null }
        : { status: "failed", errorCode: result.errorCode ?? "UNKNOWN", errorMessage: result.errorMessage ?? "Falha no envio", retryable: result.retryable ?? false }
}

const notConfigured = (): OutboundSendResult => ({ status: "failed", errorCode: WHATSAPP_NOT_CONFIGURED, errorMessage: WHATSAPP_NOT_CONFIGURED_MESSAGE, retryable: false })
const inactive = (): OutboundSendResult => ({ status: "failed", errorCode: WHATSAPP_NUMBER_INACTIVE, errorMessage: WHATSAPP_NUMBER_INACTIVE_MESSAGE, retryable: false })

const disconnected = (): OutboundSendResult => ({ status: "failed", errorCode: WHATSAPP_WEB_DISCONNECTED, errorMessage: WHATSAPP_WEB_DISCONNECTED_MESSAGE, retryable: false })

/** Envio por uma instância de WhatsApp Web (mesma idempotência da Meta; sem guarda de gasto nem registro de custos, R2). */
async function sendOutboundWeb(input: OutboundSendInput & { companyId: string; whatsappNumberId: string }, instance: IWhatsAppWebInstance): Promise<OutboundSendResult> {
    const [{ beginAttempt, finishAttempt }, { sendViaEvolution }, { connectionStateOf }] = await Promise.all([import("./idempotency/send-attempts"), import("./evolution/send"), import("./evolution/constants")])
    if (instance.removidaEm) return notConfigured()
    if (instance.ativo === false) return inactive()
    if (connectionStateOf(instance.state) !== "connected") return disconnected()
    const to = input.to.replace(/\D/g, "")
    const begin = await beginAttempt({
        companyId: input.companyId,
        idempotencyKey: input.idempotencyKey,
        messageId: input.messageId,
        correlationId: input.correlationId,
        to,
        payload: input.payload,
        phoneNumberId: `web:${String(instance._id)}`,
        wabaId: null,
        numberId: String(instance._id),
    })
    if (begin.kind === "done") return storedResult(begin.result)
    if (begin.kind === "in_progress") return { status: "failed", errorCode: "REQUEST_IN_PROGRESS", errorMessage: "Este envio já está em andamento", retryable: true }
    if (begin.kind === "conflict") return { status: "failed", errorCode: "IDEMPOTENCY_CONFLICT", errorMessage: "Chave de envio já usada com outro conteúdo", retryable: false }
    const chamadaEm = new Date()
    const result = await measureSend("whatsapp_web", () => sendViaEvolution(instance, to, input.payload))
    const aceitoEm = new Date()
    if (result.status === "sent") {
        await finishAttempt(begin.attemptId, { status: "sent", providerMessageId: result.providerMessageId, chamadaEm, aceitoEm }).catch((error: unknown) =>
            loggerFor({ companyId: input.companyId }).error({ err: error, messageId: input.messageId }, "[whatsapp-web] Enviado, mas o resultado da chave não foi gravado"),
        )
        return { status: "sent", providerMessageId: result.providerMessageId, chamadaEm, aceitoEm }
    }
    await finishAttempt(begin.attemptId, { status: "failed", errorCode: result.errorCode, errorMessage: result.errorMessage, retryable: result.retryable })
    loggerFor({ companyId: input.companyId }).warn({ messageId: input.messageId, code: result.errorCode, retryable: result.retryable }, "[whatsapp-web] Envio recusado")
    return { status: "failed", errorCode: result.errorCode, errorMessage: result.errorMessage, retryable: result.retryable }
}

export async function sendOutbound(input: OutboundSendInput): Promise<OutboundSendResult> {
    if (!input.companyId || !input.whatsappNumberId) return notConfigured()
    try {
        const { findWebInstanceDoc } = await import("./numbers/directory")
        const instance = await findWebInstanceDoc(input.companyId, input.whatsappNumberId, { includeRemoved: true })
        if (instance) return await sendOutboundWeb({ ...input, companyId: input.companyId, whatsappNumberId: input.whatsappNumberId }, instance)
        const [{ loadNumber, setNumberStatus }, { beginAttempt, finishAttempt }, { sendViaMeta }, { checkSpendGuard }, { recordSentMessage }] = await Promise.all([
            import("./numbers/credentials"),
            import("./idempotency/send-attempts"),
            import("./meta/send"),
            import("./costs/spend-guard"),
            import("./sent/record-sent"),
        ])
        const credentials = await loadNumber(input.companyId, input.whatsappNumberId)
        if (!credentials) return notConfigured()
        if (!credentials.ativo) return inactive()
        const to = input.to.replace(/\D/g, "")
        const begin = await beginAttempt({
            companyId: input.companyId,
            idempotencyKey: input.idempotencyKey,
            messageId: input.messageId,
            correlationId: input.correlationId,
            to,
            payload: input.payload,
            phoneNumberId: credentials.phoneNumberId,
            wabaId: credentials.wabaId,
            numberId: credentials.id,
        })
        if (begin.kind === "done") return storedResult(begin.result)
        if (begin.kind === "in_progress") return { status: "failed", errorCode: "REQUEST_IN_PROGRESS", errorMessage: "Este envio já está em andamento", retryable: true }
        if (begin.kind === "conflict") return { status: "failed", errorCode: "IDEMPOTENCY_CONFLICT", errorMessage: "Chave de envio já usada com outro conteúdo", retryable: false }

        const payloadKind = input.payload.type === "template" ? "template" : input.payload.type === "reaction" ? "reaction" : "other"
        const guard = await checkSpendGuard({ companyId: input.companyId, whatsappNumberId: credentials.id, origem: input.origem, payload: payloadKind })
        if (!guard.allowed) {
            await finishAttempt(begin.attemptId, { status: "failed", errorCode: guard.code, errorMessage: guard.message, retryable: guard.retryable })
            loggerFor({ companyId: input.companyId }).warn({ messageId: input.messageId, code: guard.code, origem: input.origem }, "[whatsapp] Envio recusado pelo limite de gasto")
            return { status: "failed", errorCode: guard.code, errorMessage: guard.message, retryable: guard.retryable }
        }

        const result = await measureSend("whatsapp_meta", () => sendViaMeta(credentials, to, input.payload))
        const aceitoEm = new Date()
        if (result.status === "sent") {
            // Saída do POST /messages (depois da mídia e da URL); sem ela, o envio vale só pelo aceite.
            const chamadaEm = result.dispatchedAt ?? null
            if (result.providerMessageId) {
                const payload = input.payload
                await recordSentMessage({
                    companyId: input.companyId,
                    whatsappNumberId: credentials.id,
                    phoneNumberId: credentials.phoneNumberId,
                    wabaId: credentials.wabaId,
                    providerMessageId: result.providerMessageId,
                    origem: input.origem,
                    payload: payload.type === "template" ? { type: payload.type, templateName: payload.templateName, language: payload.language } : { type: payload.type },
                    templateCategoria: input.templateCategoria ?? null,
                })
            }
            // A Meta aceitou: o resultado é "enviado" mesmo se a gravação da chave falhar (devolver
            // falha repetível aqui faria o chamador reenviar e duplicar a mensagem).
            await finishAttempt(begin.attemptId, { status: "sent", providerMessageId: result.providerMessageId, chamadaEm, aceitoEm }).catch((error: unknown) =>
                loggerFor({ companyId: input.companyId }).error({ err: error, messageId: input.messageId }, "[whatsapp] Enviado, mas o resultado da chave não foi gravado"),
            )
            return { status: "sent", providerMessageId: result.providerMessageId, chamadaEm, aceitoEm }
        }
        await finishAttempt(begin.attemptId, { status: "failed", errorCode: result.errorCode, errorMessage: result.errorMessage, retryable: result.retryable, metaCode: result.failure.metaCode ?? null })
        if (result.failure.code === "CREDENTIALS_INVALID") await setNumberStatus(credentials.id, credentials.companyId, "credenciais_invalidas", result.errorMessage)
        loggerFor({ companyId: input.companyId }).warn({ messageId: input.messageId, code: result.errorCode, metaCode: result.failure.metaCode, retryable: result.retryable }, "[whatsapp] Envio recusado pela Meta")
        return { status: "failed", errorCode: result.errorCode, errorMessage: result.errorMessage, retryable: result.retryable }
    } catch (error) {
        loggerFor({ companyId: input.companyId }).error({ err: error, messageId: input.messageId }, "[whatsapp] Falha inesperada no envio")
        integrationDebug("meta").error("Envio: falha inesperada", error, { messageId: input.messageId })
        return { status: "failed", errorCode: "CHANNEL_UNAVAILABLE", errorMessage: "Falha inesperada no envio pelo WhatsApp", retryable: true }
    }
}
