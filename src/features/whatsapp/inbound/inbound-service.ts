import { randomUUID } from "crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { WhatsAppNumber, type IWhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { getIntegrationConfig } from "@/lib/integrations/config"
import { integrationDebug } from "@/lib/integrations/debug"
import { loggerFor } from "@/lib/logger"
import { runAfterResponse } from "@/lib/after-response"
import { canonicalizeChannelNumber } from "@/features/clients/utils/phone"
import { messagePreviewText, previewKind, reactionPreviewText } from "@/features/conversations/utils/message-text"
import { downloadInboundMedia } from "@/features/conversations/services/message-media-service"
import { initialTranscription, transcribeInboundAudio } from "@/features/conversations/services/transcription-service"
import { isTranscribableAudio } from "@/features/conversations/utils/transcription"
import { WINDOW_MS } from "@/features/conversations/utils/window"
import { consentReply, detectOptOut, OPT_OUT_CONFIRMATION } from "@/features/conversations/utils/opt-out"
import { incrementUnread, publishConversationUpdated, publishToConversation, recordConversationEvent } from "@/features/conversations/services/conversation-events"
import { onInboundMessage } from "@/features/funnel/services/lead-automation"
import { evaluateConversationOwner } from "@/features/conversations/services/conversation-assignment"
import { startCampaignReservation } from "@/features/conversations/services/campaign-reservation"
import { handleInboundForAgent } from "@/features/sales-agent/services/turn-service"
import { releaseReturnedConversation } from "@/features/sales-agent/services/session-service"
import { assignCampaignLeadsOfReply } from "@/features/campaigns/services/campaign-lead-owner"
import { isReturnedAwaitingClient } from "@/features/sales-agent/utils/rules"
import { recordCampaignReply } from "@/features/campaigns/dispatch/reply-attribution"
import { applyOptOut, optOutOrigin, priceContextFor } from "../services/opt-out-service"
import { credentialsOf } from "../numbers/credentials"
import { markMessageRead } from "../meta/read-receipt"
import { sendOutbound } from "../outbound"
import type { InboundEvent } from "../meta/webhook-parser"
import { normalizeInbound, type NormalizedInbound } from "./normalizer"
import { channelHasWindow, type WhatsAppChannel } from "../numbers/channel"
import type { ReadReceiptMode } from "../numbers/constants"
import { routeInboundInCompany } from "./routing"

/**
 * Mensagens recebidas pelo webhook da Meta. O número que recebeu (`metadata.phone_number_id`)
 * identifica as empresas que o cadastraram: a mensagem entra na conversa DE CADA UMA (empresas
 * ativas). Atendimento humano + Agente Vendedor; a única resposta automática fora do agente é a
 * confirmação de descadastro/consentimento. Idempotente por `(companyId, canalMessageId)` (índice
 * único): reprocessar o mesmo evento não duplica mensagem, conversa nem card.
 */

export type InboundOutcome = "processada" | "duplicada" | "descartada"

const dbg = integrationDebug("meta")
const onlyDigits = (value: string) => value.replace(/\D/g, "")

async function applyInboundReaction(conversation: IConversation, content: { emoji: string; targetMessageId: string }) {
    const target = (await Message.findOne({ companyId: conversation.companyId, conversationId: conversation._id, canalMessageId: content.targetMessageId }).lean()) as IMessage | null
    if (!target) {
        loggerFor({ companyId: String(conversation.companyId) }).info({ conversationId: String(conversation._id) }, "[whatsapp] Reação a mensagem desconhecida ignorada")
        return null
    }
    await Message.updateOne({ _id: target._id }, { $pull: { reacoes: { autor: "cliente" } } })
    if (content.emoji) {
        await Message.updateOne({ _id: target._id }, { $push: { reacoes: { autor: "cliente", userId: null, emoji: content.emoji, em: new Date() } } })
        await Conversation.updateOne(
            { _id: conversation._id },
            { $set: { ultimaMensagemPrevia: reactionPreviewText(content.emoji, messagePreviewText(target.tipo, target.conteudo), false).slice(0, 140), ultimaMensagemTipo: "reaction", updatedAt: new Date() } },
        )
    }
    await publishToConversation(conversation, "message-updated", { messageId: String(target._id), reacao: true })
    await publishConversationUpdated((await Conversation.findById(conversation._id).lean()) as IConversation)
    return target
}

/** Confirmação automática de descadastro/consentimento: gravada no histórico e enviada pelo número da conversa (o que recebeu). */
async function sendSystemReply(conversation: IConversation, celular: string, texto: string) {
    const reply = (
        await Message.create({
            companyId: conversation.companyId,
            conversationId: conversation._id,
            direcao: "saida",
            autor: "sistema",
            tipo: "text",
            conteudo: { texto },
            status: "enviando",
            enviadaEm: new Date(),
        })
    ).toObject() as IMessage
    const result = await sendOutbound({ to: celular, payload: { type: "text", text: texto }, idempotencyKey: randomUUID(), messageId: String(reply._id), correlationId: String(conversation._id), companyId: String(conversation.companyId), whatsappNumberId: conversation.whatsappNumberId ? String(conversation.whatsappNumberId) : null, origem: "automatico" })
    await Message.updateOne(
        { _id: reply._id, status: "enviando" },
        result.status === "sent"
            ? { $set: { status: "enviada", canalMessageId: result.providerMessageId } }
            : { $set: { status: "falha", erro: { code: result.errorCode, message: result.errorMessage, retryable: result.retryable } } },
    )
    await Conversation.updateOne({ _id: conversation._id }, { $set: { ultimaMensagemEm: reply.enviadaEm, ultimaMensagemPrevia: texto.slice(0, 140), ultimaMensagemTipo: "text", vez: "cliente", ultimoOutboundEm: reply.enviadaEm } })
}

/**
 * Empresa + número que recebeu (ZC-47: número da Meta ou instância de WhatsApp Web). O fluxo de recebimento é o
 * mesmo nos dois canais; o que muda vem daqui: a janela de 24 h (só Meta), a confirmação de leitura, o download da
 * mídia e se a mensagem cria/avança lead (configurável por instância no WhatsApp Web, decisão do dono).
 */
export interface InboundTarget {
    companyId: Types.ObjectId
    numberId: Types.ObjectId
    canal: WhatsAppChannel
    /** Referência do canal gravada no roteamento (Phone number ID da Meta; `web:{id}` no WhatsApp Web). */
    channelRef: string
    confirmacaoLeitura: ReadReceiptMode
    /** Confirma a leitura (com "Digitando", quando ligado) pelo canal do número. */
    markRead: (channelMessageId: string) => Promise<void>
    criaLeads: boolean
    /** Baixar a mídia recebida para o storage na chegada (`false` = só referência, baixada ao abrir). */
    downloadMedia: boolean
}

export interface InboundSender {
    /** Número do cliente (só dígitos). */
    from: string
    displayName: string | null
}

const RELEASE_ATTEMPTS = 3

/**
 * Encaminhamento da mensagem recebida (agente ou regra da carteira). Conversa com o agente esperando o cliente (devolvida
 * ou entregue pela campanha, ZC-90) que ele não assumiu — descadastro ou falha ao abrir o atendimento —: a marca sai
 * antes da regra da carteira (condicional: só a espera sem atendimento aberto), senão a regra a deixaria sem destino.
 * Devolve `false` quando a conversa pode ter ficado sem destino (a marca não saiu ou a regra falhou): a mensagem fica com
 * o encaminhamento pendente e a reentrega o retoma. Repetir é seguro: cada passo é condicional ao estado gravado.
 */
async function routeInbound(companyId: string, conversation: IConversation, message: IMessage, kind: ReturnType<typeof detectOptOut>): Promise<boolean> {
    const log = loggerFor({ companyId })
    const context = { conversationId: String(conversation._id) }
    let agentFailed = false
    const agentOutcome = conversation.responsavelId || kind
        ? "fora"
        : await handleInboundForAgent(conversation, message).catch((error: unknown) => {
              log.warn({ err: error, ...context }, "[whatsapp] Falha ao encaminhar ao Agente Atendente")
              agentFailed = true
              return "fora" as const
          })
    if (!conversation.responsavelId && ((kind && isReturnedAwaitingClient(conversation.agente)) || agentFailed)) {
        let released = false
        for (let attempt = 1; attempt <= RELEASE_ATTEMPTS && !released; attempt++) {
            released = await releaseReturnedConversation(companyId, conversation._id, kind ? "opt_out" : "falha").then(
                () => true,
                (error: unknown) => (log.warn({ err: error, ...context, attempt }, "[whatsapp] Falha ao tirar a conversa da espera do agente"), false),
            )
        }
        if (!released) return false
    }
    // `ignorada` (ZC-69, remetente automático): a conversa fica como estava, sem vendedor nem Bolsão.
    if (!conversation.responsavelId && agentOutcome === "fora") {
        try {
            await evaluateConversationOwner(conversation._id, { origem: "inbound" })
        } catch (error) {
            log.warn({ err: error, ...context }, "[whatsapp] Falha ao aplicar a regra da carteira")
            return false
        }
        // Resposta a uma campanha "Agente Atendente" que caiu na carteira (ZC-90): o lead da campanha vai a quem recebeu.
        await assignCampaignLeadsOfReply(companyId, conversation._id, message._id).catch((error: unknown) => log.warn({ err: error, ...context }, "[whatsapp] Falha ao atribuir o lead da campanha"))
    }
    return true
}

/** Encaminha e, com destino garantido, encerra a pendência da mensagem; sem destino, ela fica pendente para a reentrega. */
async function routeAndSettle(companyId: string, conversation: IConversation, message: IMessage, kind: ReturnType<typeof detectOptOut>): Promise<boolean> {
    if (!(await routeInbound(companyId, conversation, message, kind))) {
        loggerFor({ companyId }).error({ conversationId: String(conversation._id), messageId: String(message._id) }, "[whatsapp] Encaminhamento da mensagem pendente: a reentrega retoma")
        return false
    }
    await Message.updateOne({ _id: message._id, companyId }, { $set: { encaminhamentoPendente: false } })
    return true
}

/**
 * Reentrega de uma mensagem já gravada cujo encaminhamento não terminou (ZC-90): retoma agente/regra da carteira sem
 * gravar a mensagem nem repetir descadastro, funil ou atribuição à campanha. Devolve `true` quando retomou.
 */
async function resumePendingRouting(target: InboundTarget, inbound: NormalizedInbound): Promise<boolean> {
    const companyId = String(target.companyId)
    const pending = (await Message.findOne({ companyId: target.companyId, canalMessageId: inbound.channelMessageId, encaminhamentoPendente: true }).lean()) as IMessage | null
    if (!pending) return false
    const conversation = (await Conversation.findById(pending.conversationId).lean()) as IConversation | null
    if (!conversation) return false
    const kind = detectOptOut(inbound.optOutText, { priceContext: await priceContextFor(conversation, conversation.clientId ?? null) })
    const settled = await routeAndSettle(companyId, conversation, pending, kind)
    const updated = (await Conversation.findById(conversation._id).lean()) as IConversation | null
    if (updated) await publishConversationUpdated(updated)
    loggerFor({ companyId }).info({ conversationId: String(conversation._id), settled }, "[whatsapp] Encaminhamento retomado na reentrega")
    return true
}

/** Entrega uma mensagem recebida a UMA empresa (Meta e WhatsApp Web). Idempotente por `(companyId, canalMessageId)`. */
export async function deliverInbound(target: InboundTarget, sender: InboundSender, inbound: NormalizedInbound): Promise<InboundOutcome> {
    const companyId = String(target.companyId)
    const log = loggerFor({ companyId })
    if (await Message.exists({ companyId: target.companyId, canalMessageId: inbound.channelMessageId })) return (await resumePendingRouting(target, inbound)) ? "processada" : "duplicada"
    const celular = canonicalizeChannelNumber(onlyDigits(sender.from))
    const route = await routeInboundInCompany({ companyId: target.companyId, celular, displayName: sender.displayName, phoneNumberId: target.channelRef, whatsappNumberId: target.numberId })
    const { conversation, contact } = route

    if (inbound.reaction) {
        if (inbound.reaction.targetMessageId) await applyInboundReaction(conversation, inbound.reaction)
        return "processada"
    }

    const conteudo = structuredClone(inbound.conteudo)
    if (isTranscribableAudio({ direcao: "entrada", tipo: inbound.tipo, conteudo }) && conteudo.midia) {
        const transcricao = await initialTranscription()
        if (transcricao) conteudo.midia.transcricao = transcricao
    }

    let message: IMessage
    try {
        message = (
            await Message.create({
                companyId: target.companyId,
                conversationId: conversation._id,
                direcao: "entrada",
                autor: "cliente",
                tipo: inbound.tipo,
                conteudo,
                status: "recebida",
                canalMessageId: inbound.channelMessageId,
                botaoRespondidoId: inbound.buttonPayload,
                roteamento: route.roteamento,
                enviadaEm: inbound.receivedAt,
                recebidaEm: new Date(),
                // ZC-90: só vira `false` quando a conversa tiver destino; a reentrega do evento retoma o encaminhamento.
                encaminhamentoPendente: true,
            })
        ).toObject() as IMessage
    } catch (error) {
        if ((error as { code?: number }).code === 11000) return "duplicada"
        throw error
    }

    await Conversation.updateOne(
        { _id: conversation._id },
        {
            $set: {
                ultimaInteracaoClienteEm: inbound.receivedAt,
                // A janela de 24 h só existe na Meta (ZC-47): no WhatsApp Web a conversa fica sem prazo.
                ...(channelHasWindow(target.canal) ? { janelaExpiraEm: new Date(inbound.receivedAt.getTime() + WINDOW_MS) } : {}),
                ultimaMensagemEm: inbound.receivedAt,
                ultimaMensagemPrevia: messagePreviewText(inbound.tipo, conteudo).slice(0, 140),
                ultimaMensagemTipo: previewKind(inbound.tipo, conteudo),
                vez: "nos",
                primeiraRespostaPendenteDesde: conversation.primeiraRespostaPendenteDesde ?? inbound.receivedAt,
                updatedAt: new Date(),
            },
        },
    )
    await incrementUnread(conversation._id, conversation.responsavelId ?? null)
    if (conversation.reservaCampanha && !conversation.reservaCampanha.ate) {
        await startCampaignReservation(conversation, inbound.receivedAt).catch((error: unknown) => log.warn({ err: error, conversationId: String(conversation._id) }, "[whatsapp] Falha ao iniciar a reserva da conversa"))
    }
    if (inbound.buttonPayload !== null) {
        await recordConversationEvent({ companyId: target.companyId, conversationId: conversation._id, tipo: "botao", dados: { botaoId: inbound.buttonPayload, texto: conteudo.texto ?? null } })
    }

    // Descadastro/consentimento ANTES de qualquer outra regra.
    const kind = detectOptOut(inbound.optOutText, { priceContext: await priceContextFor(conversation, contact.clientId ?? null) })
    if (kind) {
        await applyOptOut({ companyId, contact, conversation, kind, messageId: message._id })
        const reply = kind === "consentimento" ? consentReply(await optOutOrigin(companyId, contact.clientId ?? null)) : OPT_OUT_CONFIRMATION
        await sendSystemReply(conversation, celular, reply)
    } else if (target.criaLeads) {
        await onInboundMessage(companyId, contact, inbound.receivedAt)
    }

    await recordCampaignReply({ companyId, contactId: contact._id, quotedMessageId: conteudo.citacao?.canalMessageId ?? null, messageId: message._id, at: inbound.receivedAt }).catch((error: unknown) =>
        log.warn({ err: error }, "[whatsapp] Falha ao atribuir a resposta à campanha"),
    )

    await routeAndSettle(companyId, conversation, message, kind)

    const download = conteudo.midia?.status === "pendente" && target.downloadMedia
    const readNow = target.confirmacaoLeitura === "ao_receber"
    if (download || conteudo.midia?.transcricao || readNow) {
        runAfterResponse(`${target.canal}-inbound`, async () => {
            if (readNow) await target.markRead(inbound.channelMessageId).catch((error: unknown) => log.warn({ err: error }, "[whatsapp] Confirmação de leitura não enviada"))
            const stored = download || conteudo.midia?.transcricao ? await downloadInboundMedia(message) : message
            if (conteudo.midia?.transcricao) await transcribeInboundAudio(stored)
        })
    }

    const updated = (await Conversation.findById(conversation._id).lean()) as IConversation
    await publishToConversation(updated, "message-created", { conversationId: String(updated._id), messageId: String(message._id) })
    await publishConversationUpdated(updated)
    log.info({ conversationId: String(updated._id), motivo: route.roteamento.motivo, optOut: kind }, "[whatsapp] Mensagem recebida")
    return "processada"
}

function metaTarget(companyId: Types.ObjectId, number: IWhatsAppNumber, mediaMode: string): InboundTarget {
    const credentials = credentialsOf(number)
    return {
        companyId,
        numberId: number._id,
        canal: "meta",
        channelRef: number.phoneNumberId,
        confirmacaoLeitura: credentials ? (number.confirmacaoLeitura ?? "nao_enviar") : "nao_enviar",
        markRead: async (channelMessageId) => {
            if (credentials) await markMessageRead(credentials, channelMessageId, number.digitando)
        },
        criaLeads: true,
        downloadMedia: mediaMode !== "reference",
    }
}

/**
 * Uma mensagem do webhook → todas as empresas ativas que cadastraram o número que recebeu, com o
 * número ATIVO nelas (desativado não recebe: a mensagem é descartada para aquela empresa, ZC-37). Cada
 * empresa é isolada: a falha numa (registrada no log e no debug, com a empresa) não impede a entrega
 * às outras — a Meta já recebeu 200 e não reenvia.
 */
export async function processInboundEvent(event: InboundEvent): Promise<{ outcome: InboundOutcome; companies: number; failures: number }> {
    await dbConnect()
    const registered = (await WhatsAppNumber.find({ phoneNumberId: event.phoneNumberId }).lean()) as IWhatsAppNumber[]
    if (registered.length === 0) {
        dbg.warn(`Mensagem descartada: número ${event.phoneNumberId} não cadastrado em nenhuma empresa`)
        return { outcome: "descartada", companies: 0, failures: 0 }
    }
    const numbers = registered.filter((number) => number.ativo !== false)
    if (numbers.length === 0) {
        dbg.info(`Mensagem descartada: o número ${event.phoneNumberId} está desativado nas empresas que o cadastraram`)
        return { outcome: "descartada", companies: 0, failures: 0 }
    }
    const companies = (await Company.find({ _id: { $in: numbers.map((number) => number.companyId) }, ativa: true }).select({ _id: 1 }).lean()) as Array<{ _id: Types.ObjectId }>
    if (companies.length === 0) {
        dbg.warn(`Mensagem descartada: as empresas do número ${event.phoneNumberId} estão inativas`)
        return { outcome: "descartada", companies: 0, failures: 0 }
    }
    let mediaMode = "storage"
    try {
        mediaMode = (await getIntegrationConfig("meta")).inboundMediaMode
    } catch {
        mediaMode = "storage"
    }
    const inbound = normalizeInbound(event.message)
    let processed = 0
    let failures = 0
    for (const company of companies) {
        const number = numbers.find((item) => String(item.companyId) === String(company._id))!
        try {
            const outcome = await deliverInbound(metaTarget(company._id, number, mediaMode), { from: event.message.from ?? "", displayName: event.profileName }, inbound)
            if (outcome === "processada") processed += 1
        } catch (error) {
            failures += 1
            loggerFor({ companyId: String(company._id) }).error({ err: error, messageId: event.message.id }, "[whatsapp] Falha ao entregar mensagem recebida à empresa")
            dbg.error(`Mensagem ${event.message.id} não entregue à empresa ${String(company._id)}`, error)
        }
    }
    if (failures > 0 && processed === 0 && failures === companies.length) throw new Error(`Mensagem ${event.message.id} não entregue a nenhuma das ${companies.length} empresa(s)`)
    return { outcome: processed > 0 ? "processada" : "duplicada", companies: companies.length, failures }
}
