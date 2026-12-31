import type { MessageContent } from "@/lib/db/models/Message"
import { isPersonJid, jidNumber, STATUS_BROADCAST_JID } from "../evolution/constants"
import type { ParsedMessage } from "../evolution/message"
import type { NormalizedInbound } from "./normalizer"
import { separateReference } from "./site-reference"

/**
 * Mensagem do WhatsApp Web (já lida por `parseEvolutionMessage`) → o mesmo `NormalizedInbound` da Meta (ZC-47). Função
 * pura. Arquivos nascem `midia.status: "pendente"` com o id da mensagem em `referenceHandle` (baixados da Evolution).
 * `null` = ignorar: grupos, status, canais e listas de transmissão, `@lid` sem número real e tipos que não são conversa.
 */

const DEFAULT_MIME: Record<string, string> = { image: "image/jpeg", audio: "audio/ogg", video: "video/mp4", document: "application/octet-stream", sticker: "image/webp" }

/** A conversa é com uma pessoa (número de WhatsApp)? Grupos, status, canais e `@lid` sem número ficam de fora. */
export function isConversationJid(chatJid: string): boolean {
    return chatJid !== STATUS_BROADCAST_JID && isPersonJid(chatJid) && jidNumber(chatJid).length >= 8
}

export function normalizeWebInbound(message: ParsedMessage): NormalizedInbound | null {
    const inbound = normalizeMessage(message)
    return inbound && separateReference(inbound)
}

function normalizeMessage(message: ParsedMessage): NormalizedInbound | null {
    if (message.isGroup || !isConversationJid(message.chatJid) || message.ignorable) return null
    const base: MessageContent = message.quotedId ? { citacao: { canalMessageId: message.quotedId } } : {}
    const result = (tipo: NormalizedInbound["tipo"], conteudo: MessageContent, extra: Partial<NormalizedInbound> = {}): NormalizedInbound => ({
        channelMessageId: message.id,
        receivedAt: message.timestamp,
        tipo,
        conteudo: { ...base, ...conteudo },
        buttonPayload: null,
        optOutText: null,
        reaction: null,
        ...extra,
    })
    if (message.reaction) return result("unsupported", {}, { reaction: { emoji: message.reaction.emoji, targetMessageId: message.reaction.targetId } })
    if (message.media) {
        const kind = message.media.kind
        const mimeType = message.media.mimetype ?? DEFAULT_MIME[kind] ?? "application/octet-stream"
        const midia: NonNullable<MessageContent["midia"]> = {
            mediaType: kind === "sticker" ? "image" : kind,
            mimeType,
            ...(message.media.fileName ? { fileName: message.media.fileName } : {}),
            ...(message.text && kind !== "audio" && kind !== "sticker" ? { caption: message.text } : {}),
            referenceHandle: message.id,
            status: "pendente",
            ...(kind === "audio" && (message.media.voice || /ogg|opus/.test(mimeType)) ? { voz: true } : {}),
        }
        if (kind === "sticker") return result("sticker", { midia })
        return result("media", { ...(message.text && kind !== "audio" ? { texto: message.text } : {}), midia })
    }
    if (message.location) {
        const { latitude, longitude, name, address } = message.location
        return result("location", { localizacao: { latitude, longitude, ...(name ? { name } : {}), ...(address ? { address } : {}) } })
    }
    if (message.contacts) {
        return result("contacts", { contatos: message.contacts.map((contact) => ({ nome: contact.name, telefones: contact.phones.map((phone) => ({ phone: `+${phone}`, waId: phone })) })) })
    }
    if (!message.text) return null
    return result("text", { texto: message.text }, { optOutText: message.text })
}
