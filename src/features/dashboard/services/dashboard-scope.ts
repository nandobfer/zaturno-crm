import { Types } from "mongoose"
import { Lead } from "@/lib/db/models/Lead"
import { Quote, type IQuote } from "@/lib/db/models/Quote"
import type { CompanyContext } from "@/lib/auth/context"
import { leadScopeFilter } from "@/features/funnel/services/lead-access"
import { conversationMetricsScopeFilter } from "@/features/conversations/services/conversation-access"
import type { DashboardQuery } from "../schemas"

/** Filtros-base do dashboard: `companyId` + escopo do recurso + filtros de tela (só restringem). */

const ids = (values?: string[]) => (values ?? []).map((id) => new Types.ObjectId(id))

export async function dashboardLeadFilter(ctx: CompanyContext, query: DashboardQuery): Promise<Record<string, unknown>> {
    const and: Record<string, unknown>[] = [await leadScopeFilter(ctx, "dashboard.view")]
    if (query.filial?.length) and.push({ filialId: { $in: ids(query.filial) } })
    if (query.campanha?.length) and.push({ campanhaOrigemId: { $in: ids(query.campanha) } })
    return { $and: and }
}

export async function dashboardConversationFilter(ctx: CompanyContext, query: DashboardQuery): Promise<Record<string, unknown>> {
    const and: Record<string, unknown>[] = [await conversationMetricsScopeFilter(ctx)]
    if (query.filial?.length) and.push({ filialId: { $in: ids(query.filial) } })
    return { $and: and }
}

export const inRange = (field: string, inicio: Date | null, fim: Date) => ({ [field]: { ...(inicio ? { $gte: inicio } : {}), $lte: fim } })

/** Soma das cotações (por status) dos leads informados. */
export async function quoteTotal(companyId: string, leadIds: Types.ObjectId[], statuses: IQuote["status"][], extra: Record<string, unknown> = {}): Promise<number> {
    if (leadIds.length === 0) return 0
    const rows = await Quote.find({ companyId, leadId: { $in: leadIds }, status: { $in: statuses }, ...extra }).select("total").lean()
    return rows.reduce((sum, quote) => sum + (quote.total ?? 0), 0)
}

export async function leadIdsWhere(filter: Record<string, unknown>): Promise<Types.ObjectId[]> {
    return (await Lead.find(filter).select("_id").lean()).map((lead) => lead._id)
}
