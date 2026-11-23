import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Lead } from "@/lib/db/models/Lead"
import { LeadEvent } from "@/lib/db/models/LeadEvent"
import type { CompanyContext } from "@/lib/auth/context"
import { convertedValueByLead } from "./converted-value"
import type { LeadEventType, LeadStage } from "@/features/funnel/constants"
import { SALE_STAGE, orderedColumns } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import type { DashboardQuery } from "../schemas"
import type { ResultsDto } from "../types"
import { resolvePeriod } from "../utils/period"
import { indicator } from "../utils/trend"
import { dashboardLeadFilter, inRange } from "./dashboard-scope"
import { regionNames } from "@/features/companies/services/region-service"
import { Campaign, type ICampaign } from "@/lib/db/models/Campaign"
import { campaignScopeFilter } from "@/features/campaigns/services/campaign-service"
import { financialGoalSummaries, type SummaryCampaign } from "@/features/campaigns/services/campaign-goal-summary"
import { FROZEN_STATUSES } from "@/features/campaigns/services/campaign-goal-timing"
import { brasiliaDay } from "@/features/offers/constants"

/**
 * "Resultados": convertido, cotação aceita de campanha, funil por etapa e comparativos.
 * Para a Diretoria (`dashboard.base`), também por filial/regional e mensal contra o ano anterior.
 * Ausência de dado é `null` (a tela declara "sem dado"), nunca zero. Sem nomes de clientes.
 * Metas das campanhas: quantas atingiram a meta financeira e realizado × meta.
 */

/**
 * Card "Metas das campanhas": campanhas aprovadas, no escopo de campanhas, com meta financeira e
 * período cruzando o período filtrado. Em andamento conta como "atingiu" quando já chegou à meta.
 */
async function campaignGoalsSummary(ctx: CompanyContext, query: DashboardQuery, period: { inicio: Date | null; fim: Date }, now: Date): Promise<ResultsDto["metasCampanhas"]> {
    const filter: Record<string, unknown> = {
        ...(await campaignScopeFilter(ctx)),
        status: { $in: FROZEN_STATUSES },
        "metas.metrica": "financeira",
        "periodo.inicio": { $ne: null, $lte: brasiliaDay(period.fim) },
        "periodo.fim": { $ne: null, ...(period.inicio ? { $gte: brasiliaDay(period.inicio) } : {}) },
    }
    if (query.campanha?.length) filter.$and = [{ _id: { $in: query.campanha.map((id) => new Types.ObjectId(id)) } }]
    const campaigns = (await Campaign.find(filter).select("_id status periodo metas").sort({ "periodo.inicio": -1 }).limit(200).lean()) as ICampaign[]
    const summaries = [...(await financialGoalSummaries(ctx.companyId, campaigns as SummaryCampaign[], now)).values()]
    if (!summaries.length) return null
    return {
        total: summaries.length,
        atingiram: summaries.filter((item) => item.status === "atingida").length,
        realizado: Math.round(summaries.reduce((sum, item) => sum + (item.realizado ?? 0), 0) * 100) / 100,
        meta: summaries.reduce((sum, item) => sum + item.valor, 0),
    }
}
const OFFSET_MS = -3 * 3_600_000
const FUNNEL_EVENTS: LeadEventType[] = ["criacao", "etapa", "reabertura"]

/** Valor convertido (cotações aceitas) por lead convertido no intervalo. */
async function convertedByLead(companyId: string, leadIds: Types.ObjectId[], inicio: Date | null, fim: Date): Promise<Map<string, { valor: number; em: Date }>> {
    if (!leadIds.length) return new Map()
    const events = await LeadEvent.find({ companyId, leadId: { $in: leadIds }, tipo: "etapa", para: SALE_STAGE, ...inRange("em", inicio, fim) }).select("leadId em").lean()
    const converted = new Map(events.map((e) => [String(e.leadId), new Date(e.em)]))
    const values = await convertedValueByLead(companyId, [...converted.keys()].map((id) => new Types.ObjectId(id)))
    return new Map([...values].map(([key, valor]) => [key, { valor, em: converted.get(key)! }]))
}

const sum = (map: Map<string, { valor: number }>, keys?: Set<string>) => [...map].filter(([key]) => !keys || keys.has(key)).reduce((total, [, item]) => total + item.valor, 0)
const monthKey = (date: Date) => new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 7)

export async function results(ctx: CompanyContext, query: DashboardQuery, now = new Date()): Promise<ResultsDto> {
    await dbConnect()
    const period = resolvePeriod(query, now)
    const leads = await Lead.find(await dashboardLeadFilter(ctx, query)).select("_id etapa filialId campanhaOrigemId").lean()
    const ids = leads.map((lead) => lead._id)
    const campaignLeads = new Set(leads.filter((lead) => lead.campanhaOrigemId).map((lead) => String(lead._id)))

    const current = await convertedByLead(ctx.companyId, ids, period.inicio, period.fim)
    const previous = period.anterior ? await convertedByLead(ctx.companyId, ids, period.anterior.inicio, period.anterior.fim) : null
    // Parte das campanhas: a nota de campanha sem oferta converte o card, mas não conta na campanha.
    const campaignIds = [...campaignLeads].map((id) => new Types.ObjectId(id))
    const currentCampaign = await convertedByLead(ctx.companyId, campaignIds, period.inicio, period.fim)
    const previousCampaign = period.anterior ? await convertedByLead(ctx.companyId, campaignIds, period.anterior.inicio, period.anterior.fim) : null

    // Funil: leads criados, movidos de etapa ou reabertos no período, na etapa atual. "Todo o período" conta todos.
    const moved = period.inicio
        ? new Set((await LeadEvent.find({ companyId: ctx.companyId, leadId: { $in: ids }, tipo: { $in: FUNNEL_EVENTS }, ...inRange("em", period.inicio, period.fim) }).select("leadId").lean()).map((e) => String(e.leadId)))
        : null
    // Uma entrada por coluna do quadro da empresa (inclusive as criadas pela pessoa), na ordem do funil.
    const board = await getFunnelBoard(ctx.companyId)
    const funil: Record<LeadStage, number> = Object.fromEntries(orderedColumns(board).map((column) => [column.key, 0]))
    for (const lead of leads) if (!moved || moved.has(String(lead._id))) funil[lead.etapa] = (funil[lead.etapa] ?? 0) + 1

    const diretoria = ctx.can("dashboard.base")
    let porFilial: ResultsDto["porFilial"] = []
    let porRegional: ResultsDto["porRegional"] = null
    let mensal: ResultsDto["mensal"] = null
    if (diretoria) {
        const [branches, regionName] = await Promise.all([
            Branch.find({ companyId: ctx.companyId }).select("_id nome regionalId").lean(),
            regionNames(ctx.companyId),
        ])
        const regionalOf = (branch: { regionalId?: unknown }) => (branch.regionalId ? regionName.get(String(branch.regionalId)) ?? null : null)
        const leadBranch = new Map(leads.map((lead) => [String(lead._id), String(lead.filialId)]))
        const byBranch = new Map<string, number>()
        for (const [leadId, item] of current) byBranch.set(leadBranch.get(leadId) ?? "", (byBranch.get(leadBranch.get(leadId) ?? "") ?? 0) + item.valor)
        porFilial = branches.map((branch) => ({ filialId: String(branch._id), nome: branch.nome, regional: regionalOf(branch), convertido: byBranch.has(String(branch._id)) ? byBranch.get(String(branch._id))! : null }))
        const regions = new Map<string, number | null>()
        for (const row of porFilial) {
            if (!row.regional) continue
            const acc = regions.get(row.regional) ?? null
            regions.set(row.regional, row.convertido === null ? acc : (acc ?? 0) + row.convertido)
        }
        porRegional = regions.size ? [...regions].map(([regional, convertido]) => ({ regional, convertido })) : null

        // Últimos 12 meses contra os mesmos meses do ano anterior.
        const since = new Date(now.getTime() - 730 * 86_400_000)
        const history = await convertedByLead(ctx.companyId, ids, since, now)
        const byMonth = new Map<string, number>()
        for (const item of history.values()) byMonth.set(monthKey(item.em), (byMonth.get(monthKey(item.em)) ?? 0) + item.valor)
        const local = new Date(now.getTime() + OFFSET_MS)
        mensal = Array.from({ length: 12 }, (_, index) => {
            const date = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 11 + index, 1))
            const key = date.toISOString().slice(0, 7)
            const lastYear = new Date(Date.UTC(date.getUTCFullYear() - 1, date.getUTCMonth(), 1)).toISOString().slice(0, 7)
            return { mes: key, valor: byMonth.get(key) ?? null, anoAnterior: byMonth.get(lastYear) ?? null }
        })
    }

    return {
        convertido: indicator(sum(current), previous ? sum(previous) : null),
        cotacaoAceitaCampanha: indicator(sum(currentCampaign), previousCampaign ? sum(previousCampaign) : null),
        funil,
        porFilial,
        porRegional,
        mensal,
        metasCampanhas: await campaignGoalsSummary(ctx, query, period, now),
    }
}
