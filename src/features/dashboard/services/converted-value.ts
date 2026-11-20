import type { Types } from "mongoose"
import { Quote } from "@/lib/db/models/Quote"

/**
 * Regra única do valor convertido: o lead vale a soma das suas cotações aceitas. Lida pelo relatório e
 * metas da campanha, comparativo de Campanhas, Resultados e Meus resultados.
 */

const round = (value: number) => Math.round(value * 100) / 100

/** Valor convertido por lead (soma das cotações aceitas); leads sem cotação aceita ficam de fora. */
export async function convertedValueByLead(companyId: string, leadIds: readonly Types.ObjectId[]): Promise<Map<string, number>> {
    const result = new Map<string, number>()
    if (!leadIds.length) return result
    const quotes = await Quote.find({ companyId, leadId: { $in: leadIds }, status: "aceita" }).select("leadId total").lean()
    for (const quote of quotes) {
        const key = String(quote.leadId)
        result.set(key, round((result.get(key) ?? 0) + (quote.total ?? 0)))
    }
    return result
}

/** Soma do valor convertido dos leads. */
export async function convertedValueTotal(companyId: string, leadIds: readonly Types.ObjectId[]): Promise<number> {
    return round([...(await convertedValueByLead(companyId, leadIds)).values()].reduce((sum, value) => sum + value, 0))
}
