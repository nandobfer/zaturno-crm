import { z } from "zod"
import { graphRequest, type GraphError } from "./graph-client"

/**
 * Relatório de custo da Meta por número (ZC-37, custo real das campanhas): `pricing_analytics` da WABA, diário, com as
 * dimensões número e categoria de cobrança. Substitui o `get_whatsapp_cost_report` do orquestrador da origem. O filtro
 * `phone_numbers` usa o número de exibição em dígitos (não o Phone ID). Contas em linha de crédito de parceiro não trazem
 * `cost`: o custo fica 0 e o aviso explica. A Meta só informa os últimos 12 meses.
 */

export const PRICING_NO_COST_WARNING = "A Meta não informa o custo desta conta (crédito de parceiro)."
export const PRICING_RANGE_MESSAGE = "A Meta só informa custos dos últimos 12 meses."
const YEAR_MS = 365 * 86_400_000

const pointSchema = z
    .object({
        start: z.coerce.number().optional(),
        end: z.coerce.number().optional(),
        phone_number: z.string().optional(),
        pricing_category: z.string().optional(),
        volume: z.coerce.number().optional(),
        cost: z.coerce.number().optional(),
    })
    .passthrough()

const responseSchema = z
    .object({
        currency: z.string().optional(),
        pricing_analytics: z
            .object({ data: z.array(z.object({ data_points: z.array(pointSchema).optional() }).passthrough()).optional() })
            .passthrough()
            .optional(),
    })
    .passthrough()

export interface PricingPoint {
    /** Início do dia do ponto (ISO). */
    start: string | null
    phoneNumber: string | null
    pricingCategory?: string
    volume: number
    cost: number
}

export interface PricingReport {
    currency: string | null
    points: PricingPoint[]
    warnings: string[]
}

export type PricingResult = { ok: true; report: PricingReport } | { ok: false; reason: "out_of_range"; message: string } | { ok: false; reason: "graph"; error: GraphError }

const digits = (value: string) => value.replace(/\D/g, "")

/** O campo `fields` da consulta (exportado para teste): período em segundos, diário, por número e categoria. */
export function pricingAnalyticsFields(start: Date, end: Date, phoneDigits: string): string {
    const s = Math.floor(start.getTime() / 1000)
    const e = Math.floor(end.getTime() / 1000)
    return `currency,pricing_analytics.start(${s}).end(${e}).granularity(DAILY).phone_numbers(["${phoneDigits}"]).dimensions(["PHONE","PRICING_CATEGORY"])`
}

/** Pontos do relatório já normalizados (exportado para teste). Sem `cost` em todos os pontos: o aviso do crédito de parceiro. */
export function parsePricingAnalytics(body: unknown): PricingReport {
    const parsed = responseSchema.safeParse(body)
    if (!parsed.success) return { currency: null, points: [], warnings: [] }
    const raw = (parsed.data.pricing_analytics?.data ?? []).flatMap((item) => item.data_points ?? [])
    const points: PricingPoint[] = raw.map((point) => ({
        start: point.start ? new Date(point.start * 1000).toISOString() : null,
        phoneNumber: point.phone_number ?? null,
        ...(point.pricing_category ? { pricingCategory: point.pricing_category } : {}),
        volume: point.volume ?? 0,
        cost: point.cost ?? 0,
    }))
    const noCost = raw.length > 0 && raw.every((point) => point.cost === undefined)
    return { currency: parsed.data.currency ?? null, points, warnings: noCost ? [PRICING_NO_COST_WARNING] : [] }
}

export async function fetchPricingAnalytics(input: { wabaId: string; token: string; displayPhoneNumber: string; start: Date; end: Date; now?: Date }): Promise<PricingResult> {
    const now = input.now ?? new Date()
    if (now.getTime() - input.start.getTime() > YEAR_MS) return { ok: false, reason: "out_of_range", message: PRICING_RANGE_MESSAGE }
    const result = await graphRequest(input.wabaId, {
        token: input.token,
        query: { fields: pricingAnalyticsFields(input.start, input.end, digits(input.displayPhoneNumber)) },
        label: "Custo por número (pricing_analytics)",
    })
    if (!result.ok) return { ok: false, reason: "graph", error: result.error }
    return { ok: true, report: parsePricingAnalytics(result.data) }
}
