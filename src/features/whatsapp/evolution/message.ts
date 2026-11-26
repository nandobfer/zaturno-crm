import { isGroupJid, LID_JID_SUFFIX, normalizeJid } from "./constants"
import type { EvolutionMessage } from "./evolution-dto"

/**
 * Leitura pura de uma mensagem da Evolution (formato `prepareMessage`), copiada do Opex: texto, mídia, citação e
 * menções. Acrescenta reação, localização e contatos, que o Atendimento mostra.
 */

export type MediaKind = "image" | "audio" | "video" | "document" | "sticker"

export interface ParsedMessage {
    id: string
    /** JID da conversa (contato ou grupo), sem dispositivo; para `@lid`, o `remoteJidAlt` quando vier. */
    chatJid: string
    fromMe: boolean
    isGroup: boolean
    /** Autor dentro do grupo (`participant`), sem dispositivo. */
    participant: string | null
    pushName: string | null
    text: string
    media: { kind: MediaKind; mimetype: string | null; fileName: string | null; voice: boolean } | null
    /** Id da mensagem citada (`contextInfo.stanzaId`). */
    quotedId: string | null
    quotedAuthor: string | null
    mentioned: string[]
    timestamp: Date
    reaction: { targetId: string; emoji: string } | null
    location: { latitude: number; longitude: number; name: string | null; address: string | null } | null
    contacts: Array<{ name: string; phones: string[] }> | null
    /** Tipos que não são conversa (protocolo, enquete…): ignorados. */
    ignorable: boolean
}

const MEDIA_TYPES: Record<string, MediaKind> = {
    imageMessage: "image",
    audioMessage: "audio",
    videoMessage: "video",
    ptvMessage: "video",
    documentMessage: "document",
    documentWithCaptionMessage: "document",
    stickerMessage: "sticker",
}

const IGNORABLE = new Set(["protocolMessage", "pollUpdateMessage", "senderKeyDistributionMessage", "messageContextInfo", "editedMessage", "unknown"])

const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null)
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : typeof value === "string" && value.trim() && Number.isFinite(Number(value)) ? Number(value) : null)

function record(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

/** Conversa da mensagem: `@lid` vira o número real quando a Evolution manda `remoteJidAlt`. */
export function chatJidOf(key: { remoteJid: string; remoteJidAlt?: string | null }): string {
    const jid = normalizeJid(key.remoteJid)
    if (jid.endsWith(LID_JID_SUFFIX) && key.remoteJidAlt) return normalizeJid(key.remoteJidAlt)
    return jid
}

/** Telefones de um vCard (`TEL;...:+55 31 ...` ou `waid=`). */
function vcardPhones(vcard: string | null): string[] {
    if (!vcard) return []
    const phones = new Set<string>()
    for (const line of vcard.split(/\r?\n/)) {
        if (!/^(item\d+\.)?TEL/i.test(line)) continue
        const waid = /waid=(\d+)/i.exec(line)?.[1]
        const value = waid ?? line.split(":").slice(1).join(":").replace(/\D/g, "")
        if (value) phones.add(value)
    }
    return [...phones]
}

function contactsOfMessage(type: string, content: Record<string, unknown> | null): ParsedMessage["contacts"] {
    if (type === "contactMessage" && content) return [{ name: str(content.displayName) ?? "Contato", phones: vcardPhones(str(content.vcard)) }]
    if (type === "contactsArrayMessage" && content && Array.isArray(content.contacts)) {
        return content.contacts.map((item) => {
            const row = record(item) ?? {}
            return { name: str(row.displayName) ?? "Contato", phones: vcardPhones(str(row.vcard)) }
        })
    }
    return null
}

export function parseEvolutionMessage(message: EvolutionMessage): ParsedMessage {
    const body = record(message.message) ?? {}
    const type = message.messageType ?? Object.keys(body)[0] ?? "unknown"
    const kind = MEDIA_TYPES[type] ?? null
    const raw = record(body[type])
    // `documentWithCaptionMessage` embrulha o documento em `message.documentMessage`.
    const content = type === "documentWithCaptionMessage" ? (record(record(raw?.message)?.documentMessage) ?? raw) : raw
    const context = record(message.contextInfo) ?? record(content?.contextInfo) ?? {}
    const text = str(body.conversation) ?? str(record(body.extendedTextMessage)?.text) ?? str(content?.caption) ?? str(content?.text) ?? ""
    const ts = message.messageTimestamp
    const seconds = typeof ts === "number" ? ts : typeof ts === "string" ? Number(ts) : NaN
    const chatJid = chatJidOf(message.key)
    const mentioned = Array.isArray(context.mentionedJid) ? context.mentionedJid.filter((item): item is string => typeof item === "string").map(normalizeJid) : []
    const reactionKey = type === "reactionMessage" ? record(content?.key) : null
    const reaction = reactionKey && str(reactionKey.id) ? { targetId: String(reactionKey.id), emoji: typeof content?.text === "string" ? content.text : "" } : null
    const latitude = type === "locationMessage" || type === "liveLocationMessage" ? num(content?.degreesLatitude) : null
    const longitude = type === "locationMessage" || type === "liveLocationMessage" ? num(content?.degreesLongitude) : null
    const location = latitude !== null && longitude !== null ? { latitude, longitude, name: str(content?.name), address: str(content?.address) } : null
    const contacts = contactsOfMessage(type, content)
    return {
        id: message.key.id,
        chatJid,
        fromMe: message.key.fromMe === true,
        isGroup: isGroupJid(chatJid),
        participant: message.key.participant ? normalizeJid(message.key.participantAlt ?? message.key.participant) : null,
        pushName: message.pushName ?? null,
        text: reaction ? "" : text,
        media: kind ? { kind, mimetype: str(content?.mimetype), fileName: str(content?.fileName) ?? str(content?.title), voice: kind === "audio" && content?.ptt === true } : null,
        quotedId: str(context.stanzaId),
        quotedAuthor: str(context.participant) ? normalizeJid(String(context.participant)) : null,
        mentioned,
        timestamp: Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : new Date(),
        reaction,
        location,
        contacts,
        ignorable: !kind && !text && !reaction && !location && !contacts && (IGNORABLE.has(type) || type === "reactionMessage"),
    }
}
