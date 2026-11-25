import { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { loggerFor } from "@/lib/logger"
import type { NumberCredentials } from "@/features/whatsapp/numbers/credentials"
import { fetchPricingAnalytics, PRICING_MISSING_MESSAGE, type PricingPoint, type PricingReport } from "@/features/whatsapp/meta/pricing-analytics"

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
