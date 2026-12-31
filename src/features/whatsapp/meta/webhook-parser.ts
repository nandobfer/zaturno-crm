import type { TemplateWebhookUpdate } from "../templates/template-service"

/**
 * Leitura do corpo do webhook da Meta (já autenticado pela assinatura) — campo `messages` (mensagens
 * e status), eco de coexistência (`smb_message_echoes`), eventos de template e de conta/número e, na coexistência (ZC-81), o histórico (`history`) e os contatos
 * (`smb_app_state_sync`) do app WhatsApp Business. Tolerante: item malformado é ignorado, nunca lança.
 */

export interface MetaWebhookMessage {
    id?: string
    from?: string
    timestamp?: string
    type?: string
    text?: { body?: string }
    button?: { payload?: string; text?: string }
    interactive?: {
        type?: string
        button_reply?: { id?: string; title?: string }
        list_reply?: { id?: string; title?: string; description?: string }
        nfm_reply?: { body?: string; response_json?: string; name?: string }
    }
    image?: MetaMediaFile
    audio?: MetaMediaFile & { voice?: boolean }
    video?: MetaMediaFile
    document?: MetaMediaFile
    sticker?: MetaMediaFile & { animated?: boolean }
    location?: { latitude?: number; longitude?: number; name?: string; address?: string; url?: string }
    contacts?: Array<{
        name?: { formatted_name?: string; first_name?: string; last_name?: string }
        phones?: Array<{ phone?: string; wa_id?: string; type?: string }>
        emails?: Array<{ email?: string; type?: string }>
        org?: { company?: string; title?: string }
    }>
    reaction?: { message_id?: string; emoji?: string }
    order?: { catalog_id?: string; text?: string; product_items?: Array<{ product_retailer_id?: string; quantity?: number | string; item_price?: number | string; currency?: string }> }
    context?: { id?: string; from?: string; forwarded?: boolean; frequently_forwarded?: boolean }
    referral?: { source_url?: string; source_type?: string; source_id?: string; headline?: string; body?: string; thumbnail_url?: string; ctwa_clid?: string }
}

export interface MetaMediaFile {
    id?: string
    mime_type?: string
    sha256?: string
    caption?: string
    filename?: string
}

export interface InboundEvent {
    wabaId: string | null
    phoneNumberId: string
    displayPhoneNumber: string | null
    profileName: string | null
    message: MetaWebhookMessage
}

/**
 * Eco de mensagem enviada pelo app WhatsApp Business num número em coexistência (campo `smb_message_echoes`, ZC-51).
 * `from` é o número da empresa; o cliente vem em `to`.
 */
export interface EchoEvent {
    wabaId: string | null
    phoneNumberId: string
    to: string
    message: MetaWebhookMessage
}

export interface StatusEvent {
    wabaId: string | null
    phoneNumberId: string
    id: string
    status: string
    timestamp: Date
    recipientId: string | null
    errors: Array<{ code?: number; title?: string; message?: string; details?: string }>
    /** Cobrança da mensagem (`pricing` do status, ZC-37): categoria e se é cobrável; `null` quando a Meta não manda. */
    pricing: { billable: boolean; category: string | null; pricingModel: string | null; type: string | null } | null
}

export interface AccountEvent {
    wabaId: string
    field: string
    value: Record<string, unknown>
}

/** Um lote do histórico do app WhatsApp Business (coexistência, campo `history`). */
export interface HistoryEvent {
    wabaId: string | null
    phoneNumberId: string
    /** Fase (0–2) e percentual do envio informados pela Meta. */
    phase: number | null
    progress: number | null
    /** Conversas do lote: `contact` é o WhatsApp do cliente. */
    threads: Array<{ contact: string; messages: MetaWebhookMessage[] }>
    /** Erro da Meta no lote (ex.: 2593109, compartilhamento do histórico recusado no celular). */
    error: { code: number | null; message: string | null } | null
}

/** Contatos do app WhatsApp Business (coexistência, campo `smb_app_state_sync`). */
export interface ContactSyncEvent {
    wabaId: string | null
    phoneNumberId: string
    contacts: Array<{ phone: string; name: string | null; action: string }>
}

export interface ParsedWebhook {
    messages: InboundEvent[]
    statuses: StatusEvent[]
    echoes: EchoEvent[]
    history: HistoryEvent[]
    contactSyncs: ContactSyncEvent[]
    templates: TemplateWebhookUpdate[]
    accounts: AccountEvent[]
}

const TEMPLATE_FIELDS: Record<string, TemplateWebhookUpdate["kind"]> = {
    message_template_status_update: "status",
    message_template_quality_update: "quality",
    template_category_update: "category",
}

export const ACCOUNT_FIELDS = ["account_update", "account_review_update", "phone_number_quality_update", "business_capability_update"] as const

const obj = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {})
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const str = (value: unknown) => (typeof value === "string" && value ? value : typeof value === "number" ? String(value) : null)

const secondsToDate = (raw: unknown) => {
    const seconds = Number(raw)
    return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : new Date()
}

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : typeof value === "string" && value.trim() && Number.isFinite(Number(value)) ? Number(value) : null)

function parseHistoryChunk(wabaId: string | null, phoneNumberId: string, chunk: Record<string, unknown>): HistoryEvent {
    const metadata = obj(chunk.metadata)
    const rawError = obj(arr(chunk.errors)[0])
    const error = Object.keys(rawError).length > 0 ? { code: num(rawError.code), message: str(rawError.title) ?? str(rawError.message) } : null
    const threads: HistoryEvent["threads"] = []
    for (const rawThread of arr(chunk.threads)) {
        const thread = obj(rawThread)
        const contact = str(thread.id)
        if (!contact) continue
        const messages = arr(thread.messages)
            .map((raw) => obj(raw) as MetaWebhookMessage)
            .filter((message) => Boolean(message.id && message.from))
        threads.push({ contact, messages })
    }
    return { wabaId, phoneNumberId, phase: num(metadata.phase), progress: num(metadata.progress), threads, error }
}

export function parseMetaWebhook(body: unknown): ParsedWebhook {
    const parsed: ParsedWebhook = { messages: [], statuses: [], echoes: [], history: [], contactSyncs: [], templates: [], accounts: [] }
    for (const rawEntry of arr(obj(body).entry)) {
        const entry = obj(rawEntry)
        const wabaId = str(entry.id)
        for (const rawChange of arr(entry.changes)) {
            const change = obj(rawChange)
            const field = str(change.field) ?? ""
            const value = obj(change.value)
            if (field === "messages") {
                const metadata = obj(value.metadata)
                const phoneNumberId = str(metadata.phone_number_id)
                if (!phoneNumberId) continue
                const names = new Map(arr(value.contacts).map((raw) => [str(obj(raw).wa_id), str(obj(obj(raw).profile).name)]))
                for (const rawMessage of arr(value.messages)) {
                    const message = obj(rawMessage) as MetaWebhookMessage
                    if (!message.id || !message.from) continue
                    parsed.messages.push({ wabaId, phoneNumberId, displayPhoneNumber: str(metadata.display_phone_number), profileName: names.get(message.from) ?? null, message })
                }
                for (const rawStatus of arr(value.statuses)) {
                    const status = obj(rawStatus)
                    const id = str(status.id)
                    const name = str(status.status)
                    if (!id || !name) continue
                    const pricing = obj(status.pricing)
                    parsed.statuses.push({
                        wabaId,
                        phoneNumberId,
                        id,
                        status: name,
                        timestamp: secondsToDate(status.timestamp),
                        recipientId: str(status.recipient_id),
                        errors: arr(status.errors).map((raw) => {
                            const error = obj(raw)
                            const details = str(obj(error.error_data).details)
                            return {
                                ...(typeof error.code === "number" ? { code: error.code } : {}),
                                ...(str(error.title) ? { title: str(error.title)! } : {}),
                                ...(str(error.message) ? { message: str(error.message)! } : {}),
                                ...(details ? { details } : {}),
                            }
                        }),
                        pricing:
                            Object.keys(pricing).length > 0
                                ? { billable: pricing.billable === true, category: str(pricing.category), pricingModel: str(pricing.pricing_model), type: str(pricing.type) }
                                : null,
                    })
                }
                continue
            }
            if (field === "smb_message_echoes") {
                const phoneNumberId = str(obj(value.metadata).phone_number_id)
                if (!phoneNumberId) continue
                for (const rawEcho of arr(value.message_echoes)) {
                    const echo = obj(rawEcho) as MetaWebhookMessage & { to?: unknown }
                    const to = str(echo.to)
                    if (!echo.id || !to) continue
                    parsed.echoes.push({ wabaId, phoneNumberId, to, message: echo })
                }
                continue
            }
            if (field === "history") {
                const phoneNumberId = str(obj(value.metadata).phone_number_id)
                if (!phoneNumberId) continue
                for (const rawChunk of arr(value.history)) parsed.history.push(parseHistoryChunk(wabaId, phoneNumberId, obj(rawChunk)))
                continue
            }
            if (field === "smb_app_state_sync") {
                const phoneNumberId = str(obj(value.metadata).phone_number_id)
                if (!phoneNumberId) continue
                const contacts: ContactSyncEvent["contacts"] = []
                for (const rawItem of arr(value.state_sync)) {
                    const item = obj(rawItem)
                    if ((str(item.type) ?? "contact") !== "contact") continue
                    const contact = obj(item.contact)
                    const phone = str(contact.phone_number)
                    if (!phone) continue
                    contacts.push({ phone, name: str(contact.full_name) ?? str(contact.first_name), action: str(item.action) ?? "add" })
                }
                if (contacts.length > 0) parsed.contactSyncs.push({ wabaId, phoneNumberId, contacts })
                continue
            }
            const kind = TEMPLATE_FIELDS[field]
            if (kind && wabaId) {
                const templateId = str(value.message_template_id)
                if (!templateId) continue
                const reason = str(value.reason)
                const otherInfo = str(obj(value.other_info).description)
                const readable = !reason || reason === "NONE" ? otherInfo : otherInfo ? `${reason}: ${otherInfo}` : reason
                parsed.templates.push({
                    wabaId,
                    templateId,
                    kind,
                    ...(kind === "status" ? { status: str(value.event) ?? undefined, reason: readable } : {}),
                    ...(kind === "quality" ? { qualityScore: str(value.new_quality_score) ?? undefined } : {}),
                    ...(kind === "category" ? { category: str(value.new_category) ?? undefined } : {}),
                })
                continue
            }
            if (wabaId && (ACCOUNT_FIELDS as readonly string[]).includes(field)) parsed.accounts.push({ wabaId, field, value })
        }
    }
    return parsed
}
