/**
 * Origens de um corpo de webhook da Meta (sem lançar): a WABA de cada entry (`entry[].id`, presente
 * em todos os webhooks, inclusive template e conta) e os `phone_number_id` de `changes[].value.metadata`
 * (mensagens e status). Só escolhem os segredos candidatos: nada é processado antes do HMAC válido.
 */

export interface WebhookEntryOrigin {
    wabaId: string | null
    phoneNumberIds: string[]
}

export function extractWebhookOrigins(rawBody: string): WebhookEntryOrigin[] {
    let parsed: unknown
    try {
        parsed = JSON.parse(rawBody)
    } catch {
        return []
    }
    const entries = (parsed as { entry?: unknown })?.entry
    if (!Array.isArray(entries)) return []
    return entries.map((entry): WebhookEntryOrigin => {
        const value = (entry && typeof entry === "object" ? entry : {}) as { id?: unknown; changes?: unknown }
        const phones = new Set<string>()
        if (Array.isArray(value.changes)) {
            for (const change of value.changes) {
                const metadata = (change as { value?: { metadata?: { phone_number_id?: unknown } } })?.value?.metadata
                if (typeof metadata?.phone_number_id === "string" && metadata.phone_number_id) phones.add(metadata.phone_number_id)
            }
        }
        return { wabaId: typeof value.id === "string" && value.id ? value.id : null, phoneNumberIds: [...phones] }
    })
}
