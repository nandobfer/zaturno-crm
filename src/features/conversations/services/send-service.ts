import { randomUUID } from "crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Message, type IMessage, type MessageContent } from "@/lib/db/models/Message"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { isConversationMediaKey } from "@/lib/storage/keys"
import { sendOutbound, type OutboundInstruction, type OutboundSendResult } from "@/features/whatsapp/outbound"
import type { SendMessageInput, SharedContactInput, TemplateFieldsInput } from "../schemas"
import type { MessageDto } from "../types"
import { evaluateComposer } from "../utils/composer-guards"
import { senderRoleName, shouldRecordOtherReplyPill } from "../utils/sender-profile"
import { ConversationEvent } from "@/lib/db/models/ConversationEvent"
import { recordAudit } from "@/lib/audit/record"
import { CAPTION_MEDIA_TYPES, validateMediaFile, type SendableMediaType } from "../utils/media-rules"
import { messagePreviewText, previewKind, reactionPreviewText } from "../utils/message-text"
import { findScopedClient } from "@/features/clients/services/client-access"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { canAccessConversation, findScopedConversation } from "./conversation-access"
import { isOptedOut } from "./contact-opt-out"
import { publishConversationUpdated, publishToConversation, recordConversationEvent } from "./conversation-events"
import { takeConversation } from "./conversation-service"
import { buildMessageDto } from "./message-dto"
import { outboundMediaUrl } from "./message-media-service"
import { findSendableTemplate } from "./template-service"
import { MEDIA_HEADER_TYPE, missingFields, templateContent } from "../utils/template-fill"
import { touchClientContact } from "@/features/clients/services/client-contact"
import { fulfillCampaignReservation } from "./campaign-reservation"
import { assertConversationNumberUsable } from "./conversation-number"
import { channelOfNumber, requireSendingNumber } from "@/features/whatsapp/numbers/directory"
import { upsertWithRetry } from "@/features/whatsapp/inbound/routing"
import { assertSpendAllows } from "@/features/whatsapp/costs/spend-guard"

/**
 * Envio pelo canal WhatsApp (`sendOutbound`), sempre server-side. Reaplica os guardas do
 * compositor. A mensagem nasce `enviando`; `sent` → `enviada` (com
 * `providerMessageId`); recusa/erro → `falha` (reenviar usa novo `idempotencyKey`). O envio sai SEMPRE
 * pelo número da conversa (ZC-37): sem número, removido ou desativado → 409 antes de gravar a mensagem;
 * entrega/leitura chegam pelo webhook da Meta.
 *
 * O conteúdo é gravado no formato do CRM (`conteudo`) e o `payload` de envio é SEMPRE derivado
 * dele (`payloadFor`) — o reenvio monta o mesmo payload, com URL de arquivo nova.
 */

export { toMessageDto } from "./message-dto"

const onlyDigits = (value: string) => value.replace(/\D/g, "")
const hasLink = (text: string) => /https?:\/\/\S+/i.test(text)

/** Telefone do cartão de contato: `+55...` e `waId` (habilita "Conversar" no aparelho). */
function contactPhone(phone: string): { phone: string; waId: string } {
    let digits = onlyDigits(phone)
    if (!phone.trim().startsWith("+") && (digits.length === 10 || digits.length === 11)) digits = `55${digits}`
    return { phone: `+${digits}`, waId: digits }
}

function sharedContactContent(contact: SharedContactInput): NonNullable<MessageContent["contatos"]>[number] {
    return {
        nome: contact.nome,
        telefones: contact.telefones.map((item) => ({ ...contactPhone(item.phone), ...(item.type ? { type: item.type } : {}) })),
        ...(contact.emails?.length ? { emails: contact.emails.map((item) => ({ email: item.email })) } : {}),
        ...(contact.empresa ? { empresa: contact.empresa } : {}),
        ...(contact.cargo ? { cargo: contact.cargo } : {}),
    }
}

/** Resolve a mensagem citada na MESMA conversa (o cliente nunca informa o `wamid`). */
async function quoteFor(ctx: CompanyContext, conversation: IConversation, messageId: string | undefined): Promise<MessageContent["citacao"]> {
    if (!messageId) return undefined
    const target = (await Message.findOne({ _id: messageId, companyId: ctx.companyId, conversationId: conversation._id }).select("canalMessageId").lean()) as Pick<IMessage, "canalMessageId"> | null
    if (!target) throw new DomainError(404, "Mensagem citada não encontrada")
    if (!target.canalMessageId) throw new DomainError(409, "Essa mensagem ainda não foi entregue ao WhatsApp e não pode ser respondida", "QUOTE_UNAVAILABLE")
    return { canalMessageId: target.canalMessageId }
}

/**
 * Template: conferido no número de envio (aprovado, desta conta, formato suportado), variáveis
 * preenchidas e arquivo do cabeçalho quando exigido. Grava o texto já renderizado.
 */
async function templateMessageContent(ctx: CompanyContext, conversation: IConversation, input: Extract<SendMessageInput, { tipo: "template" }>): Promise<MessageContent> {
    const template = await findSendableTemplate(ctx, input.templateId, conversation.whatsappNumberId ? String(conversation.whatsappNumberId) : null)
    const values = { parametros: input.parametros, parametrosCabecalho: input.parametrosCabecalho, parametrosBotoes: input.parametrosBotoes }
    const missing = missingFields(template, values)
    if (missing.length) throw new DomainError(422, `Preencha ${missing.map((field) => field.label).join(", ")}`, "TEMPLATE_VARIABLES_MISSING", { campos: missing.map((field) => field.key).join(",") })
    const content = templateContent(template, values)
    const header = template.header
    if (header && header.format !== "TEXT") {
        const file = input.midiaCabecalho
        if (!file) throw new DomainError(422, "Este template exige um arquivo no cabeçalho", "TEMPLATE_HEADER_MEDIA_REQUIRED")
        if (!isConversationMediaKey(file.storageKey, ctx.companyId, String(conversation._id))) throw new DomainError(404, "Arquivo não encontrado", "MEDIA_NOT_FOUND")
        const mediaType = MEDIA_HEADER_TYPE[header.format]
        const check = validateMediaFile({ mimeType: file.mimeType, fileName: file.fileName, size: file.fileSize }, mediaType)
        if (!check.ok) throw new DomainError(422, check.message, "MEDIA_NOT_ALLOWED")
        content.midia = { mediaType, mimeType: check.mimeType, fileName: file.fileName, fileSize: file.fileSize, storageKey: file.storageKey, status: "disponivel" }
    }
    return content
}

/** Pedido de envio → mensagem gravada (`tipo` + `conteudo`). Valida arquivo e chave no servidor. */
async function contentFor(ctx: CompanyContext, conversation: IConversation, input: SendMessageInput): Promise<{ tipo: IMessage["tipo"]; conteudo: MessageContent }> {
    const citacao = await quoteFor(ctx, conversation, input.responderA)
    const withQuote = (conteudo: MessageContent): MessageContent => (citacao ? { ...conteudo, citacao } : conteudo)
    switch (input.tipo) {
        case "template":
            return { tipo: "template", conteudo: withQuote(await templateMessageContent(ctx, conversation, input)) }
        case "interactive_buttons":
            return { tipo: "interactive_buttons", conteudo: withQuote({ texto: input.texto, botoes: input.botoes, cabecalho: input.cabecalho, rodape: input.rodape }) }
        case "media": {
            if (!isConversationMediaKey(input.storageKey, ctx.companyId, String(conversation._id))) throw new DomainError(404, "Arquivo não encontrado", "MEDIA_NOT_FOUND")
            const check = validateMediaFile({ mimeType: input.mimeType, fileName: input.fileName, size: input.fileSize }, input.mediaType)
            if (!check.ok) throw new DomainError(422, check.message, "MEDIA_NOT_ALLOWED")
            const caption = CAPTION_MEDIA_TYPES.includes(check.mediaType) ? input.legenda : undefined
            return {
                tipo: check.mediaType === "sticker" ? "sticker" : "media",
                conteudo: withQuote({
                    midia: {
                        mediaType: check.mediaType,
                        mimeType: check.mimeType,
                        fileName: input.fileName,
                        fileSize: input.fileSize,
                        storageKey: input.storageKey,
                        status: "disponivel",
                        ...(caption ? { caption } : {}),
                        ...(check.mediaType === "audio" && input.voz ? { voz: true, duracaoSegundos: input.duracaoSegundos } : {}),
                    },
                }),
            }
        }
        case "location":
            return { tipo: "location", conteudo: withQuote({ localizacao: { latitude: input.latitude, longitude: input.longitude, name: input.nome, address: input.endereco } }) }
        case "contacts":
            return { tipo: "contacts", conteudo: withQuote({ contatos: input.contatos.map(sharedContactContent) }) }
        case "interactive_list":
            return {
                tipo: "interactive_list",
                conteudo: withQuote({
                    texto: input.texto,
                    cabecalho: input.cabecalho,
                    rodape: input.rodape,
                    lista: { buttonText: input.botaoLista, sections: input.secoes.map((section) => ({ title: section.titulo, rows: section.opcoes.map((row) => ({ id: row.id, title: row.titulo, description: row.descricao })) })) },
                }),
            }
        case "interactive_cta_url":
            return { tipo: "interactive_cta_url", conteudo: withQuote({ texto: input.texto, cabecalho: input.cabecalho, rodape: input.rodape, link: { buttonText: input.botaoTexto, url: input.url } }) }
        case "location_request":
            return { tipo: "location_request", conteudo: withQuote({ texto: input.texto }) }
        default:
            return { tipo: "text", conteudo: withQuote({ texto: input.texto }) }
    }
}

const textHeader = (text?: string) => (text ? { header: { type: "text" as const, text } } : {})
const footer = (text?: string) => (text ? { footer: text } : {})

/** Mensagem gravada → instrução de envio (envio e reenvio). */
export async function payloadFor(message: Pick<IMessage, "tipo" | "conteudo" | "companyId" | "conversationId">): Promise<OutboundInstruction> {
    const content = message.conteudo ?? {}
    const reply = content.citacao ? { replyToMessageId: content.citacao.canalMessageId } : {}
    switch (message.tipo) {
        case "template": {
            const media = content.midia
            const headerMedia = media?.storageKey
                ? {
                      headerMedia: {
                          type: media.mediaType as "image" | "video" | "document",
                          link: await outboundMediaUrl(String(message.companyId), String(message.conversationId), media.storageKey),
                          ...(media.mediaType === "document" && media.fileName ? { fileName: media.fileName } : {}),
                      },
                  }
                : {}
            return {
                type: "template",
                templateName: content.templateName ?? "",
                parameters: Object.fromEntries((content.parametros ?? []).map((value, index) => [String(index + 1), value])),
                ...(content.language ? { language: content.language } : {}),
                ...(content.parametrosCabecalho && Object.keys(content.parametrosCabecalho).length ? { headerParameters: content.parametrosCabecalho } : {}),
                ...headerMedia,
                ...(content.parametrosBotoes?.length ? { buttonParameters: content.parametrosBotoes } : {}),
                ...reply,
            }
        }
        case "interactive_buttons":
            return { type: "interactive_buttons", body: content.texto ?? "", buttons: content.botoes ?? [], ...textHeader(content.cabecalho), ...footer(content.rodape), ...reply }
        case "media":
        case "sticker": {
            const media = content.midia
            if (!media?.storageKey) throw new DomainError(409, "O arquivo desta mensagem não está mais disponível", "MEDIA_NOT_FOUND")
            const referenceUrl = await outboundMediaUrl(String(message.companyId), String(message.conversationId), media.storageKey)
            return {
                type: "media",
                mediaType: media.mediaType as SendableMediaType,
                mimeType: media.mimeType ?? "application/octet-stream",
                referenceUrl,
                ...(media.mediaType === "document" && media.fileName ? { fileName: media.fileName } : {}),
                ...(media.caption ? { caption: media.caption } : {}),
                ...reply,
            }
        }
        case "location": {
            const location = content.localizacao!
            return { type: "location", latitude: location.latitude, longitude: location.longitude, ...(location.name ? { name: location.name } : {}), ...(location.address ? { address: location.address } : {}), ...reply }
        }
        case "contacts":
            return {
                type: "contacts",
                contacts: (content.contatos ?? []).map((contact) => ({
                    name: { formattedName: contact.nome, firstName: contact.nome.split(" ")[0] || contact.nome, ...(contact.nome.includes(" ") ? { lastName: contact.nome.split(" ").slice(1).join(" ") } : {}) },
                    phones: contact.telefones.filter((phone) => phone.phone).map((phone) => ({ phone: phone.phone!, ...(phone.type ? { type: phone.type } : {}), ...(phone.waId ? { waId: phone.waId } : {}) })),
                    ...(contact.emails?.length ? { emails: contact.emails.map((email) => ({ email: email.email, type: "WORK" })) } : {}),
                    ...(contact.empresa || contact.cargo ? { organization: { ...(contact.empresa ? { company: contact.empresa } : {}), ...(contact.cargo ? { title: contact.cargo } : {}) } } : {}),
                })),
                ...reply,
            }
        case "interactive_list":
            return {
                type: "interactive_list",
                body: content.texto ?? "",
                buttonText: content.lista?.buttonText ?? "Ver opções",
                sections: (content.lista?.sections ?? []).map((section) => ({ ...(section.title ? { title: section.title } : {}), rows: section.rows.map((row) => ({ id: row.id, title: row.title, ...(row.description ? { description: row.description } : {}) })) })),
                ...textHeader(content.cabecalho),
                ...footer(content.rodape),
                ...reply,
            }
        case "interactive_cta_url":
            return { type: "interactive_cta_url", body: content.texto ?? "", buttonText: content.link?.buttonText ?? "Abrir", url: content.link?.url ?? "", ...textHeader(content.cabecalho), ...footer(content.rodape), ...reply }
        case "location_request":
            return { type: "location_request", body: content.texto ?? "", ...reply }
        default: {
            const text = content.texto ?? ""
            return { type: "text", text, ...(hasLink(text) ? { previewUrl: true } : {}), ...reply }
        }
    }
}

const numberIdOf = (conversation: Pick<IConversation, "whatsappNumberId">) => (conversation.whatsappNumberId ? String(conversation.whatsappNumberId) : null)

async function sendViaChannel(conversation: IConversation, contact: IContact, messageId: string, payload: OutboundInstruction): Promise<OutboundSendResult> {
    const idempotencyKey = randomUUID()
    try {
        return await sendOutbound({ to: contact.celular!, payload, idempotencyKey, messageId, correlationId: String(conversation._id), companyId: String(conversation.companyId), whatsappNumberId: numberIdOf(conversation), origem: "manual" })
    } catch (error) {
        return { status: "failed", errorCode: "CHANNEL_UNAVAILABLE", errorMessage: error instanceof Error ? error.message : "Falha no envio", retryable: true }
    }
}

async function dispatch(ctx: CompanyContext, conversation: IConversation, contact: IContact, message: IMessage): Promise<IMessage> {
    const idempotencyKey = randomUUID()
    await Message.updateOne({ _id: message._id }, { $set: { status: "enviando", idempotencyKey, erro: null } })
    let result: OutboundSendResult
    try {
        const payload = await payloadFor(message)
        result = await sendOutbound({
            to: contact.celular!,
            payload,
            idempotencyKey,
            messageId: String(message._id),
            correlationId: String(conversation._id),
            companyId: String(conversation.companyId),
            whatsappNumberId: numberIdOf(conversation),
            origem: "manual",
        })
    } catch (error) {
        const domain = error instanceof DomainError
        result = {
            status: "failed",
            errorCode: domain ? (error.code ?? "INVALID") : "CHANNEL_UNAVAILABLE",
            errorMessage: error instanceof Error ? error.message : "Falha no envio",
            retryable: !domain,
        }
    }
    let updated: IMessage
    if (result.status === "sent") {
        const ids = { canalMessageId: result.providerMessageId, outboundMessageId: result.outboundMessageId ?? null }
        // Só grava "enviada" se ainda estiver enviando: um evento `message.status` (entregue/lida)
        // pode ter chegado antes desta resposta, e o status nunca volta.
        updated =
            ((await Message.findOneAndUpdate({ _id: message._id, status: "enviando" }, { $set: { status: "enviada", erro: null, ...ids } }, { returnDocument: "after" }).lean()) as IMessage | null) ??
            ((await Message.findOneAndUpdate({ _id: message._id }, { $set: ids }, { returnDocument: "after" }).lean()) as IMessage)
    } else {
        const $set = { status: "falha", erro: { code: result.errorCode, message: result.errorMessage, retryable: result.retryable } }
        updated = (await Message.findOneAndUpdate({ _id: message._id }, { $set }, { returnDocument: "after" }).lean()) as IMessage
    }
    if (result.status === "failed") {
        await recordConversationEvent({ companyId: ctx.companyId, conversationId: conversation._id, tipo: "falha_envio", dados: { messageId: String(message._id), motivo: result.errorMessage }, userId: ctx.auth.userId })
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).warn({ conversationId: String(conversation._id), code: result.errorCode, tipo: message.tipo }, "[conversations] Falha no envio")
    }
    await publishToConversation(conversation, "message-status", { messageId: String(message._id), status: updated.status })
    return updated
}

/**
 * Guardas do servidor para qualquer envio fora de template (e reação): permissão, contato com
 * celular, assumida por outro, opt-out, janela. Conversa sem responsável é assumida.
 * `inicio`: nova conversa por template — a posse é implícita no início e dispensa
 * `conversations.take` (o Bolsão continua exigindo `conversations.bolsao`, no `takeConversation`).
 * `conversations.reply_others`: responde a conversa assumida por outra pessoa sem
 * tirar o responsável e, com o Agente Vendedor atendendo, assume mesmo sem `conversations.take`.
 */
async function prepareReply(ctx: CompanyContext, conversationId: string, template: boolean, options: SendOptions = {}): Promise<{ conversation: IConversation; contact: IContact; porOutro: boolean }> {
    const needed = template ? "conversations.send_template" : "conversations.reply"
    if (!ctx.can(needed)) throw new DomainError(403, "Você não tem permissão para este envio")
    await dbConnect()
    let conversation = await findScopedConversation(ctx, conversationId)
    const contact = (await Contact.findOne({ _id: conversation.contactId, companyId: ctx.companyId }).lean()) as IContact | null
    if (!contact?.celular) throw new DomainError(409, "Contato sem celular válido para WhatsApp", "NO_PHONE")
    await assertConversationNumberUsable(conversation)
    // ZC-47: no WhatsApp Web não há janela de 24 h nem template (o guarda usa o canal do número da conversa).
    const canal = await channelOfNumber(ctx.companyId, numberIdOf(conversation))

    const guard = evaluateComposer({
        currentUserId: ctx.auth.userId,
        responsavelId: conversation.responsavelId ? String(conversation.responsavelId) : null,
        canReplyOthers: ctx.can("conversations.reply_others"),
        optOut: await isOptedOut(ctx.companyId, contact),
        hasConversation: true,
        janelaExpiraEm: conversation.janelaExpiraEm,
        ...(canal === "web" ? { numero: { ativo: true, removido: false, canal, conectada: true } } : {}),
    })
    const allowed = template ? guard.canSendTemplate : guard.canSendText
    if (!allowed) throw new DomainError(409, guard.message ?? "Envio bloqueado", `BLOCKED_${guard.block?.toUpperCase()}`)
    if (!conversation.responsavelId) {
        // Só quem assumiu responde: responder uma conversa sem responsável a assume.
        if (!options.inicio && !canTakeByReplying(ctx, conversation)) throw new DomainError(403, "Assuma a conversa para responder", "TAKE_REQUIRED")
        await takeConversation(ctx, conversationId)
        conversation = await findScopedConversation(ctx, conversationId)
    }
    const porOutro = Boolean(conversation.responsavelId && String(conversation.responsavelId) !== ctx.auth.userId)
    return { conversation, contact, porOutro }
}

/** Responder assume: com `conversations.take` ou, com o agente atendendo, `conversations.reply_others`. */
export function canTakeByReplying(ctx: Pick<CompanyContext, "can">, conversation: Pick<IConversation, "agente">): boolean {
    return ctx.can("conversations.take") || (conversation.agente?.status === "atendendo" && ctx.can("conversations.reply_others"))
}

/** Perfil exibido de quem envia: o do usuário REAL (autoria), nunca o simulado. */
function senderProfile(ctx: CompanyContext): string | null {
    return senderRoleName((ctx.auth.real ?? ctx.auth).roles)
}

/**
 * Envio de quem não é o responsável: pílula "{nome} ({perfil}) respondeu nesta
 * conversa" na primeira resposta depois da última mensagem do responsável, auditoria do envio e
 * as mensagens anteriores contam como lidas para todos (com a confirmação de leitura ao cliente).
 * O responsável não muda e não há notificação extra.
 */
async function recordOtherReply(ctx: CompanyContext, conversation: IConversation, message: IMessage): Promise<void> {
    const me = new Types.ObjectId(ctx.auth.userId)
    const [lastOwner, lastPill] = await Promise.all([
        Message.findOne({ companyId: ctx.companyId, conversationId: conversation._id, autor: "usuario", userId: conversation.responsavelId, _id: { $ne: message._id } })
            .sort({ enviadaEm: -1 })
            .select("enviadaEm")
            .lean(),
        ConversationEvent.findOne({ companyId: ctx.companyId, conversationId: conversation._id, tipo: "resposta_outro", userId: me }).sort({ em: -1 }).select("em").lean(),
    ])
    if (shouldRecordOtherReplyPill(lastOwner?.enviadaEm ?? null, lastPill?.em ?? null)) {
        await recordConversationEvent({ companyId: ctx.companyId, conversationId: conversation._id, tipo: "resposta_outro", dados: { perfilNome: message.autorPerfil ?? null }, userId: ctx.auth.userId })
    }
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Conversa",
        entidadeId: String(conversation._id),
        acao: "ENVIAR",
        depois: { messageId: String(message._id), tipo: message.tipo, responsavelId: String(conversation.responsavelId), porOutro: true },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ conversationId: String(conversation._id), responsavelId: String(conversation.responsavelId) }, "[conversations] Resposta de quem não é o responsável")
}

/** Quem não é o responsável respondeu: tudo o que estava pendente conta como lido para todos. */
async function markReadForEveryone(conversation: IConversation): Promise<void> {
    await Conversation.updateOne({ _id: conversation._id }, { $set: { naoLidas: [] } })
}

interface SendOptions {
    inicio?: boolean
}

export async function sendMessage(ctx: CompanyContext, conversationId: string, input: SendMessageInput, options: SendOptions = {}): Promise<MessageDto> {
    const { conversation, contact, porOutro } = await prepareReply(ctx, conversationId, input.tipo === "template", options)
    // Limite de gasto (ZC-45): recusa antes de gravar a mensagem (409; no plano, `PLAN_LIMIT_REACHED`).
    await assertSpendAllows({ companyId: ctx.companyId, whatsappNumberId: numberIdOf(conversation), origem: "manual", payload: input.tipo === "template" ? "template" : "other" })
    const { tipo, conteudo } = await contentFor(ctx, conversation, input)
    const now = new Date()
    const created = (await Message.create({
        companyId: ctx.companyId,
        conversationId: conversation._id,
        direcao: "saida",
        autor: "usuario",
        userId: new Types.ObjectId(ctx.auth.userId),
        autorPerfil: senderProfile(ctx),
        porOutro,
        tipo,
        conteudo,
        status: "enviando",
        enviadaEm: now,
        whatsappNumberId: conversation.whatsappNumberId ?? null,
    })).toObject() as IMessage
    await Conversation.updateOne(
        { _id: conversation._id },
        {
            $set: {
                ultimaMensagemEm: now,
                ultimaMensagemPrevia: messagePreviewText(tipo, conteudo).slice(0, 140),
                ultimaMensagemTipo: previewKind(tipo, conteudo),
                vez: "cliente",
                ultimoOutboundEm: now,
                primeiraRespostaPendenteDesde: null,
                updatedAt: now,
            },
        },
    )
    // Mensagem de uma pessoa ao cliente zera a contagem da Devolução ao Bolsão (issue #88).
    await touchClientContact(ctx.companyId, conversation.clientId, now)
    // Reserva da conversa da campanha (issue #245): só a mensagem da própria vendedora reservada cumpre.
    if (conversation.reservaCampanha) await fulfillCampaignReservation(ctx.companyId, conversation._id, ctx.auth.userId)
    // A pílula entra antes do `message-created`: a linha do tempo recarrega já com ela.
    if (porOutro) await recordOtherReply(ctx, conversation, created)
    await publishToConversation(conversation, "message-created", { conversationId: String(conversation._id), messageId: String(created._id) })
    const sent = await dispatch(ctx, conversation, contact, created)
    if (porOutro) await markReadForEveryone(conversation)
    await publishConversationUpdated((await Conversation.findById(conversation._id).lean()) as IConversation)
    return buildMessageDto(ctx.companyId, conversation._id, sent)
}

/**
 * Conversa do contato de um cliente NUM NÚMERO da empresa (empresa → escopo do cliente), criada se não
 * existir. Usada para iniciar conversa por template (Nova conversa escolhe o número), para subir o arquivo do
 * cabeçalho antes do envio e pelas propostas e cotações. Sem número informado vale o único ativo da empresa;
 * número desativado, de outra empresa ou faltando a escolha → erro antes de gravar algo.
 */
export async function ensureContactConversation(ctx: CompanyContext, contactId: string, numberId?: string | null): Promise<IConversation> {
    await dbConnect()
    if (!Types.ObjectId.isValid(contactId)) throw new DomainError(404, "Contato não encontrado")
    // ZC-47: aceita número da Meta ou instância de WhatsApp Web (ativa e conectada).
    const number = await requireSendingNumber(ctx.companyId, numberId)
    const whatsappNumberId = new Types.ObjectId(number.id)
    const contact = (await Contact.findOne({ _id: contactId, companyId: ctx.companyId }).lean()) as IContact | null
    if (!contact?.clientId) throw new DomainError(404, "Contato não encontrado")
    const client = await findScopedClient(ctx, String(contact.clientId))
    if (!contact.whatsappValido || !contact.celular) throw new DomainError(409, "Contato sem celular válido para WhatsApp", "NO_PHONE")
    if (await isOptedOut(ctx.companyId, contact)) throw new DomainError(409, "O cliente está em opt-out", "BLOCKED_OPT_OUT")
    // Buscada sem escopo: a de outra pessoa (inclusive de outra carteira) recusa antes de gravar algo.
    const existing = (await Conversation.findOne({ companyId: ctx.companyId, contactId: contact._id, whatsappNumberId }).lean()) as IConversation | null
    if (existing?.responsavelId && String(existing.responsavelId) !== ctx.auth.userId) throw await assumedByOtherError(ctx, existing)
    if (existing?.bolsaoDesde && !ctx.can("conversations.bolsao")) {
        throw new DomainError(403, "Conversa no Bolsão: você não tem permissão para assumir conversas do Bolsão", "BOLSAO_FORBIDDEN")
    }
    return upsertWithRetry(
        async () =>
            (await Conversation.findOneAndUpdate(
                { companyId: ctx.companyId, contactId: contact._id, whatsappNumberId },
                { $setOnInsert: { clientId: client._id, filialId: client.filialId, createdAt: new Date() } },
                { upsert: true, returnDocument: "after" },
            ).lean()) as IConversation,
    )
}

/**
 * 409 `BLOCKED_ASSUMIDA_OUTRO`: o nome do responsável e o id da conversa só saem quando quem
 * pergunta vê a conversa (sem revelar quem atende outra carteira).
 */
async function assumedByOtherError(ctx: CompanyContext, conversation: IConversation): Promise<DomainError> {
    if (!(await canAccessConversation(ctx, String(conversation._id)))) {
        return new DomainError(409, "Este contato já está em atendimento por outra pessoa", "BLOCKED_ASSUMIDA_OUTRO")
    }
    const responsavelId = String(conversation.responsavelId)
    const responsavelNome = (await userDisplayNames([responsavelId])).get(responsavelId) ?? null
    return new DomainError(409, `Este contato já está em atendimento com ${responsavelNome ?? "outra pessoa"}`, "BLOCKED_ASSUMIDA_OUTRO", {
        conversationId: String(conversation._id),
        responsavelNome,
    })
}

/**
 * Inicia a conversa com um contato do cliente — só por template. Cria ou
 * reaproveita a conversa do contato e quem inicia fica responsável, mesmo sem
 * `conversations.take`. Com cabeçalho de mídia, o arquivo já subiu por
 * `contacts/{id}/conversation/upload-url` e chega em `midiaCabecalho`.
 */
export async function startConversation(ctx: CompanyContext, contactId: string, template: TemplateFieldsInput, numberId?: string | null): Promise<{ conversationId: string; message: MessageDto }> {
    if (!ctx.can("conversations.send_template")) throw new DomainError(403, "Você não tem permissão para enviar templates")
    const conversation = await ensureContactConversation(ctx, contactId, numberId)
    const message = await sendMessage(ctx, String(conversation._id), { tipo: "template", ...template }, { inicio: true })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ conversationId: String(conversation._id), contactId }, "[conversations] Conversa iniciada por template")
    return { conversationId: String(conversation._id), message }
}

/**
 * Nova conversa pelo WhatsApp Web (ZC-47): sem template — cria (ou reaproveita) a conversa do contato na instância
 * escolhida e quem inicia fica responsável; a primeira mensagem é escrita no compositor, em texto livre.
 */
export async function openWebConversation(ctx: CompanyContext, contactId: string, numberId: string): Promise<{ conversationId: string }> {
    if (!ctx.can("conversations.reply")) throw new DomainError(403, "Você não tem permissão para iniciar conversas")
    await requireSendingNumber(ctx.companyId, numberId, { canais: ["web"] })
    const conversation = await ensureContactConversation(ctx, contactId, numberId)
    if (!conversation.responsavelId) await takeConversation(ctx, String(conversation._id))
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ conversationId: String(conversation._id), contactId }, "[conversations] Conversa aberta pelo WhatsApp Web")
    return { conversationId: String(conversation._id) }
}

/** Reenvia uma mensagem que falhou (mesma mensagem, NOVO `idempotencyKey`, sem duplicar). */
export async function retryMessage(ctx: CompanyContext, conversationId: string, messageId: string): Promise<MessageDto> {
    await dbConnect()
    const conversation = await findScopedConversation(ctx, conversationId)
    if (!Types.ObjectId.isValid(messageId)) throw new DomainError(404, "Mensagem não encontrada")
    const message = (await Message.findOne({ _id: messageId, companyId: ctx.companyId, conversationId: conversation._id }).lean()) as IMessage | null
    if (!message) throw new DomainError(404, "Mensagem não encontrada")
    if (message.status !== "falha" || message.autor !== "usuario") throw new DomainError(409, "Só mensagens com falha podem ser reenviadas", "NOT_FAILED")
    if (conversation.responsavelId && String(conversation.responsavelId) !== ctx.auth.userId && !ctx.can("conversations.reply_others")) {
        throw new DomainError(409, "Só quem assumiu a conversa pode reenviar", "BLOCKED_ASSUMIDA_OUTRO")
    }
    const contact = (await Contact.findOne({ _id: conversation.contactId, companyId: ctx.companyId }).lean()) as IContact | null
    if (!contact?.celular) throw new DomainError(409, "Contato sem celular válido para WhatsApp", "NO_PHONE")
    if (await isOptedOut(ctx.companyId, contact)) throw new DomainError(409, "O cliente está em opt-out", "BLOCKED_OPT_OUT")
    await assertConversationNumberUsable(conversation)
    await assertSpendAllows({ companyId: ctx.companyId, whatsappNumberId: numberIdOf(conversation), origem: "manual", payload: message.tipo === "template" ? "template" : "other" })
    const sent = await dispatch(ctx, conversation, contact, message)
    return buildMessageDto(ctx.companyId, conversation._id, sent)
}

/**
 * Reação do atendente a uma mensagem (`reaction`). Mesmos guardas do texto. Uma reação
 * por atendente: reagir de novo troca o emoji; `emoji: ""` remove. Não vira balão.
 */
export async function reactToMessage(ctx: CompanyContext, conversationId: string, messageId: string, emoji: string): Promise<MessageDto> {
    const { conversation, contact } = await prepareReply(ctx, conversationId, false)
    if (!Types.ObjectId.isValid(messageId)) throw new DomainError(404, "Mensagem não encontrada")
    const target = (await Message.findOne({ _id: messageId, companyId: ctx.companyId, conversationId: conversation._id }).lean()) as IMessage | null
    if (!target) throw new DomainError(404, "Mensagem não encontrada")
    if (!target.canalMessageId) throw new DomainError(409, "Essa mensagem ainda não foi entregue ao WhatsApp e não pode receber reação", "REACTION_UNAVAILABLE")
    const result = await sendViaChannel(conversation, contact, String(target._id), { type: "reaction", targetMessageId: target.canalMessageId, emoji })
    if (result.status === "failed") {
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).warn({ conversationId: String(conversation._id), code: result.errorCode }, "[conversations] Falha ao reagir")
        throw new DomainError(502, result.errorMessage || "Não foi possível enviar a reação", result.errorCode)
    }
    const me = new Types.ObjectId(ctx.auth.userId)
    await Message.updateOne({ _id: target._id }, { $pull: { reacoes: { autor: "usuario", userId: me } } })
    if (emoji) await Message.updateOne({ _id: target._id }, { $push: { reacoes: { autor: "usuario", userId: me, emoji, em: new Date() } } })
    if (emoji) {
        await Conversation.updateOne(
            { _id: conversation._id },
            { $set: { ultimaMensagemPrevia: reactionPreviewText(emoji, messagePreviewText(target.tipo, target.conteudo), true).slice(0, 140), ultimaMensagemTipo: "reaction", updatedAt: new Date() } },
        )
        await publishConversationUpdated((await Conversation.findById(conversation._id).lean()) as IConversation)
    }
    await publishToConversation(conversation, "message-updated", { messageId: String(target._id), reacao: true })
    const updated = (await Message.findById(target._id).lean()) as IMessage
    return buildMessageDto(ctx.companyId, conversation._id, updated)
}
