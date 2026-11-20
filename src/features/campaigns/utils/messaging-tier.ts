/**
 * Limite de mensagens do número na Meta: destinatários distintos por 24 h.
 * Aceita qualquer `TIER_<n>` ou `TIER_<n>K` (inclusive tiers novos da Meta).
 * Devolve o número, `null` para `TIER_UNLIMITED` ou `undefined` quando o valor não é reconhecido.
 */
export function messagingTierLimit(tier: unknown): number | null | undefined {
    if (typeof tier !== "string") return undefined
    const value = tier.trim().toUpperCase()
    if (value === "TIER_UNLIMITED" || value === "UNLIMITED") return null
    const match = /^TIER_(\d+)(K)?$/.exec(value)
    if (!match) return undefined
    const amount = Number(match[1]) * (match[2] ? 1000 : 1)
    return amount > 0 ? amount : undefined
}

/** Campo atual da Meta (no número e na WABA); o limite é do portfólio de negócio. */
export const CURRENT_LIMIT_FIELD = "whatsapp_business_manager_messaging_limit"
/** Campo descontinuado pela Meta, lido só por compatibilidade. */
export const LEGACY_LIMIT_FIELD = "messaging_limit_tier"

/** De onde veio o limite: número (campo atual), número (campo antigo) ou conta (WABA). */
export type MessagingLimitSource = "numero" | "numero_legado" | "conta"

export interface MessagingLimitReading {
    tier: string
    /** Destinatários por 24 h; `null` = sem limite. */
    limite: number | null
    fonte: MessagingLimitSource
}

interface MetaPartLike {
    available: boolean
    data?: Record<string, unknown>
}

export interface MessagingLimitMeta {
    phoneNumber?: MetaPartLike
    businessAccount?: MetaPartLike
}

function candidates(meta: MessagingLimitMeta): Array<{ fonte: MessagingLimitSource; raw: unknown }> {
    const phone = meta.phoneNumber?.available ? meta.phoneNumber.data : undefined
    const waba = meta.businessAccount?.available ? meta.businessAccount.data : undefined
    return [
        { fonte: "numero", raw: phone?.[CURRENT_LIMIT_FIELD] },
        { fonte: "numero_legado", raw: phone?.[LEGACY_LIMIT_FIELD] },
        { fonte: "conta", raw: waba?.[CURRENT_LIMIT_FIELD] },
    ]
}

/**
 * Limite de 24 h lido nesta ordem, pulando valor ausente ou não reconhecido: campo atual do
 * número → campo antigo do número → campo atual da WABA. `null` quando nenhuma fonte serve.
 */
export function readMessagingLimit(meta: MessagingLimitMeta): MessagingLimitReading | null {
    for (const { fonte, raw } of candidates(meta)) {
        const limite = messagingTierLimit(raw)
        if (limite !== undefined) return { tier: String(raw), limite, fonte }
    }
    return null
}

/** Valores brutos de cada fonte (para log quando nenhum é reconhecido). */
export function rawMessagingLimits(meta: MessagingLimitMeta): Record<MessagingLimitSource, unknown> {
    return Object.fromEntries(candidates(meta).map(({ fonte, raw }) => [fonte, raw])) as Record<MessagingLimitSource, unknown>
}

/** Rótulo legível: "2.000 destinatários por 24 h", "Sem limite", o valor cru se desconhecido ou `null`. */
export function messagingLimitLabel(meta: MessagingLimitMeta): string | null {
    const reading = readMessagingLimit(meta)
    if (reading) return reading.limite === null ? "Sem limite" : `${reading.limite.toLocaleString("pt-BR")} destinatários por 24 h`
    const raw = candidates(meta).find(({ raw }) => typeof raw === "string" && raw.trim() !== "")?.raw
    return typeof raw === "string" ? raw : null
}
