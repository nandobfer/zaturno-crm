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
import { detectOptOut } from "@/features/conversations/utils/opt-out"
import { incrementUnread, publishConversationUpdated, publishToConversation, recordConversationEvent } from "@/features/conversations/services/conversation-events"
import { prepareInboundMarketing } from "@/features/marketing/services/attribution-service"
import { referenceCandidate } from "@/features/marketing/sites/services/whatsapp-reference-redemption"
import { settleOpportunity, settleOrigin } from "@/features/marketing/services/recovery-service"
import { startCampaignReservation } from "@/features/conversations/services/campaign-reservation"
import { advanceRouting, applyInboundOptOut, releaseRoutingClaim, attributeInboundReply, newRoutingClaim, PENDING_ROUTING_STAGES, resumeInboundRouting, routeAndSettle } from "./inbound-routing"
import { priceContextFor } from "../services/opt-out-service"
import { credentialsOf } from "../numbers/credentials"
import { markMessageRead } from "../meta/read-receipt"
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
    /** WhatsApp Web: telefone que recebeu, só quando o evento informa. A instância continua a mesma quando troca de telefone. */
    telefone?: string | null
    confirmacaoLeitura: ReadReceiptMode
    /** Confirma a leitura (com "Digitando", quando ligado) pelo canal do número. */
    markRead: (channelMessageId: string) => Promise<void>
    criaLeads: boolean
    /** ZC-93: o número atende mais de uma empresa (a origem não confirma a anunciante). */
    numeroCompartilhado?: boolean
    /** Conta do WhatsApp (WABA) que recebeu, informada pelo evento, e a do cadastro do número; só na Meta. */
    wabaId?: string | null
    wabaCadastrada?: string | null
    /** Baixar a mídia recebida para o storage na chegada (`false` = só referência, baixada ao abrir). */
    downloadMedia: boolean
}

export interface InboundSender {
    /** Número do cliente (só dígitos). */
    from: string
    displayName: string | null
}

/** Entrega uma mensagem recebida a UMA empresa (Meta e WhatsApp Web). Idempotente por `(companyId, canalMessageId)`. */
export async function deliverInbound(target: InboundTarget, sender: InboundSender, inbound: NormalizedInbound): Promise<InboundOutcome> {
    // Chegada no CRM (ZC-90): a do webhook quando informada; senão, a entrada aqui — antes do roteamento e da gravação.
    const arrivedAt = inbound.arrivedAt ?? new Date()
    const companyId = String(target.companyId)
    const log = loggerFor({ companyId })
    if (await Message.exists({ companyId: target.companyId, canalMessageId: inbound.channelMessageId })) {
        // Reentrega de mensagem com o encaminhamento por terminar (ZC-90): retoma da etapa gravada, sem gravar outra.
        const pending = (await Message.findOne({ companyId: target.companyId, canalMessageId: inbound.channelMessageId, encaminhamento: { $in: [...PENDING_ROUTING_STAGES] } }).lean()) as IMessage | null
        if (pending) {
            await resumeInboundRouting(pending)
            return "processada"
        }
        // Só a origem publicitária ficou por terminar (ZC-93): o encaminhamento já tem destino e não se repete.
        const origin = (await Message.findOne({ companyId: target.companyId, canalMessageId: inbound.channelMessageId, "marketing.estado": "pendente", "marketing.resolvida": true }).select("_id companyId").lean()) as IMessage | null
        if (origin) await settleOrigin(origin._id, target.companyId)
        return "duplicada"
    }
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

    // ZC-93: o que esta empresa pode guardar da origem é decidido antes da gravação; o resto é descartado aqui.
    const marketing = target.criaLeads
        ? await prepareInboundMarketing({
              companyId,
              contactId: contact._id,
              canal: target.canal,
              referral: inbound.referral ?? null,
              occurredAt: inbound.receivedAt,
              compartilhado: Boolean(target.numeroCompartilhado),
              wabaId: target.wabaId ?? null,
              wabaCadastrada: target.wabaCadastrada ?? null,
              phoneNumberId: target.channelRef,
          })
        : null
    // ZC-97: a referência do site fica só pela impressão, até a oportunidade ser resolvida.
    const referencia = marketing && (await referenceCandidate({ companyId, numberId: String(target.numberId), telefone: target.telefone ?? null, from: celular, codigos: inbound.referencias }))
    if (marketing && referencia) marketing.referencia = referencia

    const claim = newRoutingClaim()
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
                recebidaEm: arrivedAt,
                // ZC-90: etapas do encaminhamento, com a reserva desta entrega (expira se ela cair no meio).
                encaminhamento: "descadastro",
                encaminhamentoReserva: claim,
                ...(marketing ? { marketing } : {}),
            })
        ).toObject() as IMessage
    } catch (error) {
        if ((error as { code?: number }).code === 11000) return "duplicada"
        throw error
    }

    // Falha antes de concluir as etapas: a reserva desta entrega sai, e a reentrega ou a rotina retomam na hora (ZC-90).
    let kind: ReturnType<typeof detectOptOut>
    try {
        await Conversation.updateOne(
            { _id: conversation._id },
            {
                $set: {
                    ultimaInteracaoClienteEm: inbound.receivedAt,
                    // A janela de 24 h só existe na Meta (ZC-47): no WhatsApp Web a conversa fica sem prazo.
                    ...(channelHasWindow(target.canal) ? { janelaExpiraEm: new Date(inbound.receivedAt.getTime() + WINDOW_MS) } : {}),
                    ultimaMensagemEm: inbound.receivedAt,
                    ultimaEntradaEm: arrivedAt,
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
        kind = detectOptOut(inbound.optOutText, { priceContext: await priceContextFor(conversation, contact.clientId ?? null) })
        if (kind) await applyInboundOptOut(companyId, conversation, contact, message._id, kind, celular)
        // A oportunidade é gravada na mensagem antes de a etapa avançar: a retomada usa a mesma, sem criar outra (ZC-93).
        await settleOpportunity(message, contact, { skip: Boolean(kind) })
        // Etapas do encaminhamento (ZC-90), com a reserva desta entrega: descadastro concluído → resposta ligada à campanha
        // ANTES do encaminhamento (o agente abre o atendimento com a campanha dela) → agente ou carteira. O que falhar fica
        // pendente e a rotina `atendimento-encaminhamento-pendente` (ou a reentrega) retoma da etapa gravada.
        if (
            (await advanceRouting(message, "descadastro", "atribuir_campanha", claim.token)) &&
            (await attributeInboundReply(companyId, conversation, message, claim.token))
        ) {
            await routeAndSettle(companyId, conversation, message, kind, claim.token)
        }
    } catch (error) {
        await releaseRoutingClaim(message, claim.token).catch(() => undefined)
        throw error
    }

    if (marketing && !kind) await settleOrigin(message._id, target.companyId)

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

function metaTarget(companyId: Types.ObjectId, number: IWhatsAppNumber, mediaMode: string, numeroCompartilhado: boolean, wabaId: string | null): InboundTarget {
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
        numeroCompartilhado,
        wabaId,
        wabaCadastrada: number.wabaId ?? null,
        downloadMedia: mediaMode !== "reference",
    }
}

/**
 * Uma mensagem do webhook → todas as empresas ativas que cadastraram o número que recebeu, com o
 * número ATIVO nelas (desativado não recebe: a mensagem é descartada para aquela empresa, ZC-37). Cada
 * empresa é isolada: a falha numa (registrada no log e no debug, com a empresa) não impede a entrega
 * às outras — a Meta já recebeu 200 e não reenvia.
 */
export async function processInboundEvent(event: InboundEvent, arrivedAt: Date = new Date()): Promise<{ outcome: InboundOutcome; companies: number; failures: number }> {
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
    const inbound: NormalizedInbound = { ...normalizeInbound(event.message), arrivedAt }
    let processed = 0
    let failures = 0
    for (const company of companies) {
        const number = numbers.find((item) => String(item.companyId) === String(company._id))!
        try {
            const outcome = await deliverInbound(metaTarget(company._id, number, mediaMode, companies.length > 1, event.wabaId), { from: event.message.from ?? "", displayName: event.profileName }, inbound)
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
