import { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { loggerFor } from "@/lib/logger"
import type { NumberCredentials } from "@/features/whatsapp/numbers/credentials"
import { fetchPricingAnalytics, PRICING_MISSING_MESSAGE, type PricingPoint, type PricingReport } from "@/features/whatsapp/meta/pricing-analytics"
import { normalizeCategory } from "./constants"

/**
 * Custo real na Meta por número (ZC-37, extraído na ZC-45 para servir às campanhas e à aba Custos da empresa):
 * `pricing_analytics` da WABA do número, diário, por categoria. Consultado sob demanda (sem cache).
 */

export const COST_UNAVAILABLE_MESSAGE = "Não foi possível obter o custo real na Meta."

/** Início do dia em Brasília (o relatório DAILY agrupa por dia). */
export const dayStart = (date: Date) => {
    const local = new Date(date.getTime() - 3 * 3_600_000)
    return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + 3 * 3_600_000)
}

/** O mesmo Phone ID cadastrado em outra empresa: o custo do número é rateado (o número é compartilhado). */
export async function isSharedNumber(number: Pick<NumberCredentials, "companyId" | "phoneNumberId">): Promise<boolean> {
    return Boolean(await WhatsAppNumber.exists({ phoneNumberId: number.phoneNumberId, companyId: { $ne: new Types.ObjectId(number.companyId) } }))
}

/** Relatório da Meta do número no período; falha da Graph → 502 `COST_REPORT_UNAVAILABLE`. */
export async function numberCostReport(number: NumberCredentials, inicio: Date, fim: Date, now: Date): Promise<PricingReport | { foraDoLimite: string }> {
    const result = await fetchPricingAnalytics({ wabaId: number.wabaId, token: number.accessToken, displayPhoneNumber: number.displayPhoneNumber ?? "", start: inicio, end: fim, now })
    if (result.ok) return result.report
    if (result.reason === "out_of_range") return { foraDoLimite: result.message }
    loggerFor({ companyId: number.companyId }).warn({ numberId: number.id, code: result.error.code, httpStatus: result.error.httpStatus }, "[whatsapp] Custo real indisponível na Meta")
    throw new DomainError(502, COST_UNAVAILABLE_MESSAGE, "COST_REPORT_UNAVAILABLE")
}

/**
 * Custo informado pela Meta em todos os pontos do relatório, por categoria (maiúsculas). `null` quando algum ponto com
 * volume não tem custo (crédito de parceria) ou o relatório não trouxe dados.
 */
export function reportCostByCategory(report: Pick<PricingReport, "points" | "warnings">): Record<string, number> | null {
    if (report.warnings.includes(PRICING_MISSING_MESSAGE)) return null
    const result: Record<string, number> = {}
    for (const point of report.points as PricingPoint[]) {
        if (point.cost === null) {
            if (point.volume > 0) return null
            continue
        }
        const key = (point.pricingCategory ?? "").toUpperCase() || "NAO_INFORMADA"
        result[key] = (result[key] ?? 0) + point.cost
    }
    return result
}

/**
 * Mensagens do registro (`whatsapp_sent_messages`, todas as empresas do número) num bloco de tempo, pela categoria
 * efetiva: a do `pricing`, senão a do template, senão serviço (texto livre). `cobravel`: o estimado as cobra.
 */
export interface RegisteredBucket {
    /** Início do bloco (ISO). */
    em: string
    categoria: string
    cobravel: boolean
    total: number
}

/** Grupo cru do registro (campos como gravados), antes da categoria efetiva. */
export interface RegisteredRaw {
    em: Date | string
    template: boolean
    templateCategoria: string | null
    /** A Meta já informou a cobrança (`pricing`). */
    registrada: boolean
    categoria: string | null
    cobravel: boolean | null
    total: number
}

/**
 * Categoria efetiva e cobrança de um grupo do registro, na mesma regra de `estimateCost`: cobrança informada → a
 * categoria dela (sem categoria: a do template, ou serviço no texto livre) e o `cobravel` da Meta; sem cobrança → template
 * na categoria do template (cobrável), texto livre em serviço na franquia (não cobrável). Template sem categoria
 * conhecida fica `NAO_INFORMADA` e não casa com nenhuma categoria da Meta.
 */
export function registeredBucketOf(raw: RegisteredRaw): RegisteredBucket {
    const fallback = raw.template ? normalizeCategory(raw.templateCategoria) ?? "NAO_INFORMADA" : "SERVICE"
    const categoria = (raw.registrada ? normalizeCategory(raw.categoria) : null) ?? fallback
    const cobravel = raw.registrada ? Boolean(raw.cobravel) : raw.template
    return { em: new Date(raw.em).toISOString(), categoria, cobravel, total: raw.total }
}

export interface ReportReconciliation {
    /** Mensagens que a Meta cobrou (custo > 0) e não estão no registro, e a parte do custo delas (micro-reais). */
    foraDoRegistro: { mensagens: number; micros: number }
    /** Mensagens que o estimado cobra e a Meta informou com custo 0 (ex.: número de teste). */
    naoCobradas: number
    /** Relatório da Meta por categoria. */
    porCategoria: Record<string, { mensagens: number; micros: number }>
}

const DAY_MS = 86_400_000
const micros = (reais: number) => Math.round(reais * 1_000_000)
/** A Meta ainda consolida o custo dos pontos que terminaram há menos de 24 h (o real varia entre consultas). */
export const CONSOLIDATION_MS = DAY_MS

/**
 * Conciliação (ZC-62, pura): compara cada ponto do `pricing_analytics` (intervalo `[start, end)` no fuso da WABA e
 * categoria) com o registro no mesmo intervalo. O excedente da Meta num ponto com custo é cobrança que o Zaturno não
 * contabilizou (antes do registro, por fora do Zaturno ou sem confirmação de entrega), com custo proporcional.
 * "Não cobradas" só conta pontos já consolidados (terminados há 24 h ou mais): custo 0 no dia corrente pode ser cobrança
 * que ainda não apareceu. `null` quando o relatório não sustenta o custo (mesma regra de `reportCostByCategory`).
 */
export function reconcileReport(report: Pick<PricingReport, "points" | "warnings">, registered: readonly RegisteredBucket[], now: Date = new Date()): ReportReconciliation | null {
    if (!reportCostByCategory(report)) return null
    const buckets = registered.map((row) => ({ ...row, at: new Date(row.em).getTime(), categoria: row.categoria.toUpperCase() }))
    const result: ReportReconciliation = { foraDoRegistro: { mensagens: 0, micros: 0 }, naoCobradas: 0, porCategoria: {} }
    for (const point of report.points) {
        if (point.volume <= 0 && !point.cost) continue
        const categoria = (point.pricingCategory ?? "").toUpperCase() || "NAO_INFORMADA"
        const cost = point.cost ?? 0
        const row = (result.porCategoria[categoria] ??= { mensagens: 0, micros: 0 })
        row.mensagens += point.volume
        row.micros += micros(cost)
        if (!point.start || point.volume <= 0) continue
        const start = new Date(point.start).getTime()
        const end = point.end ? new Date(point.end).getTime() : start + DAY_MS
        const inPoint = buckets.filter((bucket) => bucket.categoria === categoria && bucket.at >= start && bucket.at < end)
        const own = inPoint.reduce((sum, bucket) => sum + bucket.total, 0)
        const excess = Math.max(0, point.volume - own)
        if (cost > 0 && excess > 0) {
            result.foraDoRegistro.mensagens += excess
            result.foraDoRegistro.micros += Math.round((micros(cost) * excess) / point.volume)
        }
        const consolidated = now.getTime() - end >= CONSOLIDATION_MS
        if (cost === 0 && consolidated) result.naoCobradas += Math.min(point.volume, inPoint.filter((bucket) => bucket.cobravel).reduce((sum, bucket) => sum + bucket.total, 0))
    }
    return result
}
