import { normalizeJid } from "./constants"
import { evolutionMessageSchema, type EvolutionMessage } from "./evolution-dto"

/** Leitura pura dos eventos do webhook da Evolution (copiada do Opex; nomes variam entre `messages.upsert` e `MESSAGES_UPSERT`). */

/** `messages.upsert` / `MESSAGES_UPSERT` / `messages-upsert` → `MESSAGES_UPSERT`. */
export function normalizeEventName(event: string): string {
    return event.replace(/[.-]/g, "_").toUpperCase()
}

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === null || value === undefined ? [] : [value])

function record(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null)

/** Mensagens de um `MESSAGES_UPSERT` (um objeto ou lista; também aceita `{ messages: [...] }`). */
export function messagesOf(data: unknown): EvolutionMessage[] {
    const inner = record(data)?.messages
    const items = inner !== undefined ? asArray(inner) : asArray(data)
    const out: EvolutionMessage[] = []
    for (const item of items) {
        const parsed = evolutionMessageSchema.safeParse(item)
        if (parsed.success) out.push(parsed.data)
    }
    return out
}

export interface ConnectionUpdate {
    state: string
    ownerJid: string | null
    profileName: string | null
    profilePictureUrl: string | null
}

export function connectionOf(data: unknown): ConnectionUpdate | null {
    const row = record(data)
    const state = str(row?.state)
    if (!row || !state) return null
    return { state, ownerJid: str(row.wuid) ? normalizeJid(String(row.wuid)) : null, profileName: str(row.profileName), profilePictureUrl: str(row.profilePictureUrl) }
}

/**
 * Só os campos de perfil que vieram preenchidos: o `CONNECTION_UPDATE` nem sempre traz o nome e a foto, e gravar
 * `null` apagaria o perfil que o `fetchInstances` já tinha completado.
 */
export function filledProfileFields<T extends Record<string, string | null | undefined>>(fields: T): Partial<Record<keyof T, string>> {
    const out: Partial<Record<keyof T, string>> = {}
    for (const [key, value] of Object.entries(fields)) if (typeof value === "string" && value.trim()) out[key as keyof T] = value
    return out
}

export interface QrUpdate {
    base64: string | null
    code: string | null
    pairingCode: string | null
    limitReached: boolean
}

export function qrOf(data: unknown): QrUpdate | null {
    const row = record(data)
    if (!row) return null
    const qr = record(row.qrcode)
    if (qr) return { base64: str(qr.base64), code: str(qr.code), pairingCode: str(qr.pairingCode), limitReached: false }
    if (typeof row.message === "string" && /limit/i.test(row.message)) return { base64: null, code: null, pairingCode: null, limitReached: true }
    return null
}

/** Situação de mensagem enviada no CRM: `enviada` | `entregue` | `lida`. */
export type DeliveryStatus = "enviada" | "entregue" | "lida"

export interface MessageStatusUpdate {
    messageId: string
    remoteJid: string | null
    fromMe: boolean
    status: DeliveryStatus
}

const STATUS_MAP: Record<string, DeliveryStatus> = {
    SERVER_ACK: "enviada",
    DELIVERY_ACK: "entregue",
    READ: "lida",
    PLAYED: "lida",
    "2": "enviada",
    "3": "entregue",
    "4": "lida",
    "5": "lida",
}

/** `MESSAGES_UPDATE`: situação das mensagens (`keyId`/`key.id` + `status`); o que não mapeia é descartado. */
export function statusUpdatesOf(data: unknown): MessageStatusUpdate[] {
    const out: MessageStatusUpdate[] = []
    for (const item of asArray(data)) {
        const row = record(item)
        if (!row) continue
        const key = record(row.key)
        const id = str(row.keyId) ?? str(key?.id)
        const rawStatus = row.status ?? record(row.update)?.status
        const status = rawStatus === undefined || rawStatus === null ? undefined : STATUS_MAP[String(rawStatus)]
        if (!id || !status) continue
        out.push({ messageId: id, remoteJid: str(row.remoteJid) ?? str(key?.remoteJid), fromMe: (row.fromMe ?? key?.fromMe) === true, status })
    }
    return out
}
