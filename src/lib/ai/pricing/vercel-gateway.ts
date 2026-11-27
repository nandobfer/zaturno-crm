import type { ModelPrice, PriceRates, PriceTier } from "./types"

/**
 * Preço do catálogo do Vercel AI Gateway (ZC-63, módulo PURO; só no CRM). `GET https://ai-gateway.vercel.sh/v1/models`
 * (público) traz em cada modelo `pricing` em US$ **por token**, como texto: `input`, `output`, `input_cache_read`,
 * `input_cache_write` e as faixas `input_tiers`/`output_tiers`/`input_cache_read_tiers`/`input_cache_write_tiers`
 * (`{ cost, min, max? }`, `max` exclusivo). Conferido em 27/11/2026. Usado quando o Gateway informa custo "0" (BYOK)
 * ou não informa o custo da chamada.
 */

export interface VercelGatewayTierRaw {
    cost?: string | number
    min?: number
    max?: number
}

export interface VercelGatewayPricingRaw {
    input?: string | number
    output?: string | number
    input_cache_read?: string | number
    input_cache_write?: string | number
    input_tiers?: VercelGatewayTierRaw[]
    output_tiers?: VercelGatewayTierRaw[]
    input_cache_read_tiers?: VercelGatewayTierRaw[]
    input_cache_write_tiers?: VercelGatewayTierRaw[]
}

/** Só os preços por modelo (é o que vai para a memória e o banco). */
export type VercelGatewayPricingCatalog = Record<string, VercelGatewayPricingRaw>

const PER = 1_000_000

/** US$ por token (texto ou número) → US$ por 1M; inválido ou negativo = `null`. */
function perMillion(value: unknown): number | null {
    const number = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN
    return Number.isFinite(number) && number >= 0 ? Math.round(number * PER * 1e9) / 1e9 : null
}

/** Reduz a lista `/v1/models` aos preços dos modelos de linguagem. */
export function parseVercelGatewayPricing(body: unknown): VercelGatewayPricingCatalog {
    const catalog: VercelGatewayPricingCatalog = {}
    const list = body && typeof body === "object" ? (body as { data?: unknown }).data : null
    if (!Array.isArray(list)) return catalog
    for (const item of list) {
        const raw = item as { id?: unknown; type?: unknown; pricing?: unknown }
        if (typeof raw?.id !== "string" || (raw.type && raw.type !== "language")) continue
        if (raw.pricing && typeof raw.pricing === "object") catalog[raw.id] = raw.pricing as VercelGatewayPricingRaw
    }
    return catalog
}

/** Preço do modelo pelo catálogo do Gateway; `null` sem preço de entrada e saída. */
export function vercelGatewayPrice(pricing: VercelGatewayPricingRaw | null | undefined, catalogAt: string | null): ModelPrice | null {
    if (!pricing) return null
    const input = perMillion(pricing.input)
    const output = perMillion(pricing.output)
    if (input === null || output === null) return null
    const base: PriceRates = { inputPerMTok: input, outputPerMTok: output, cacheReadPerMTok: perMillion(pricing.input_cache_read), cacheWritePerMTok: perMillion(pricing.input_cache_write) }
    const inputTiers = (pricing.input_tiers ?? []).filter((tier) => perMillion(tier?.cost) !== null).sort((a, b) => (a.min ?? 0) - (b.min ?? 0))
    if (inputTiers.length < 2) return { source: "vercel-gateway-catalog", tiers: [{ maxContext: null, rates: base }], catalogAt }
    const at = (list: VercelGatewayTierRaw[] | undefined, index: number) => perMillion([...(list ?? [])].sort((a, b) => (a.min ?? 0) - (b.min ?? 0))[index]?.cost)
    const tiers: PriceTier[] = inputTiers.map((tier, index) => ({
        maxContext: typeof tier.max === "number" && Number.isFinite(tier.max) ? tier.max - 1 : null,
        rates: {
            inputPerMTok: perMillion(tier.cost)!,
            outputPerMTok: at(pricing.output_tiers, index) ?? base.outputPerMTok,
            cacheReadPerMTok: at(pricing.input_cache_read_tiers, index) ?? base.cacheReadPerMTok,
            cacheWritePerMTok: at(pricing.input_cache_write_tiers, index) ?? base.cacheWritePerMTok,
        },
    }))
    return { source: "vercel-gateway-catalog", tiers, catalogAt }
}
