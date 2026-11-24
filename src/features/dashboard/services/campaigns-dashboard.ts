import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Campaign, type ICampaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Client } from "@/lib/db/models/Client"
import { Lead } from "@/lib/db/models/Lead"
import { Quote } from "@/lib/db/models/Quote"
import type { CompanyContext } from "@/lib/auth/context"
import { campaignSituation } from "@/features/campaigns/utils/campaign-situation"
import { financialGoalSummaries } from "@/features/campaigns/services/campaign-goal-summary"
import type { DashboardQuery } from "../schemas"
import type { CampaignsDashboardDto } from "../types"
import { resolvePeriod } from "../utils/period"
import { inRange } from "./dashboard-scope"
import { agentCampaignSummaries } from "./sales-agent-dashboard"
import { progressByCampaign } from "@/features/campaigns/services/dispatch-dto"
import { pauseReasonLabel, throttleReasonLabel } from "@/features/campaigns/utils/dispatch"
import { loggerFor } from "@/lib/logger"
import { billableByCampaign, campaignCostRange, confirmedCampaignCost, COST_UNAVAILABLE_MESSAGE, isPartial, numberCostReport } from "@/features/campaigns/services/campaign-cost-service"
import { isPricingInRange, PRICING_MISSING_MESSAGE, PRICING_RANGE_MESSAGE } from "@/features/whatsapp/meta/pricing-analytics"
import { loadNumber } from "@/features/whatsapp/numbers/credentials"

/**
 * "Campanhas" com os dados do disparo: progresso das ativas e, por campanha,
 * disparos, taxa de resposta, leads, opt-outs, convertido e meta financeira (% e status). Para quem vê custos (Diretoria +
 * `dashboard.campaigns.costs`): custo REAL da Meta rateado pelo volume (ZC-37), retorno e taxa de opt-out. O
 * progresso é contado nos destinatários (`progressByCampaign`, motor de disparo do CRM).
 */

type CampaignRow = Pick<ICampaign, "_id" | "codigo" | "nome" | "status" | "disparo" | "periodo" | "metas" | "whatsappNumberId" | "template">

/**
 * Custo real por campanha: um relatório por número de envio (`whatsappNumberId`), no período de todas as campanhas
 * dele, com os pontos filtrados pela faixa de dias de cada campanha. Número removido ou sem número de exibição: sem
 * custo (`null`). Falha da Meta lança (o painel mostra o aviso de indisponível).
 */
type RealCost = { value: number; currency: string }
async function realCosts(companyId: string, campaigns: CampaignRow[], now: Date) {
    const costs = new Map<string, RealCost>()
    const warnings = new Set<string>()
    let parcial = false
    const byNumber = new Map<string, CampaignRow[]>()
    for (const campaign of campaigns) {
        const numberId = campaign.whatsappNumberId ? String(campaign.whatsappNumberId) : null
        if (!numberId || !campaign.disparo?.iniciadoEm) continue
        if (!isPricingInRange(campaignCostRange(campaign.disparo, now).inicio, now)) {
            warnings.add(PRICING_RANGE_MESSAGE)
            continue
        }
        byNumber.set(numberId, [...(byNumber.get(numberId) ?? []), campaign])
    }
    if (!byNumber.size) return { costs, parcial, warnings }
    const billable = await billableByCampaign(companyId, [...byNumber.values()].flat())
    for (const [numberId, group] of byNumber) {
        const number = await loadNumber(companyId, numberId)
        if (!number?.displayPhoneNumber) continue
        const ranges = group.map((campaign) => {
            if (isPartial(campaign.disparo, now)) parcial = true
            const { inicio, fim } = campaignCostRange(campaign.disparo, now)
            return { campaign, start: inicio.getTime(), end: fim.getTime() }
        })
        const start = Math.min(...ranges.map((range) => range.start))
        const end = Math.max(...ranges.map((range) => range.end))
        const report = await numberCostReport(number, new Date(start), new Date(end), now).catch((error: unknown) => {
            loggerFor({ companyId }).warn({ err: error }, "[dashboard] Custo real do número indisponível")
            warnings.add(COST_UNAVAILABLE_MESSAGE)
            return null
        })
        if (!report) continue
        if ("foraDoLimite" in report) continue
        for (const range of ranges) {
            const points = report.points.filter((point) => {
                const at = point.start ? new Date(point.start).getTime() : Number.NaN
                return at >= range.start && at < range.end
            })
            const id = String(range.campaign._id)
            const confirmed = confirmedCampaignCost(billable.get(id) ?? {}, points, report.warnings)
            if (confirmed && report.currency) costs.set(id, { value: confirmed.custo, currency: report.currency })
            else if (!report.warnings.length) warnings.add(PRICING_MISSING_MESSAGE)
        }
        for (const warning of report.warnings) warnings.add(warning)
    }
    return { costs, parcial, warnings }
}

/** Status do card "Acompanhamento dos disparos", na ordem de exibição (em envio primeiro). */
const DISPATCH_STATUSES: readonly ICampaign["status"][] = ["em_disparo", "agendada", "pausada"]

/**
 * Convertido por campanha, pela mesma regra das linhas da campanha (relatório e metas): as cotações
 * aceitas dos leads da campanha em Convertido.
 */
async function convertedValue(companyId: string, campaignIds: Types.ObjectId[]): Promise<{ leads: Map<string, number>; converted: Map<string, number> }> {
    const leads = await Lead.find({ companyId, campanhaOrigemId: { $in: campaignIds } }).select("_id campanhaOrigemId etapa").lean()
    const count = new Map<string, number>()
    const converted = new Map<string, number>()
    const add = (id: string, valor: number) => converted.set(id, Math.round(((converted.get(id) ?? 0) + valor) * 100) / 100)
    const campaignOfLead = new Map<string, string>()
    for (const lead of leads) {
        const id = String(lead.campanhaOrigemId)
        count.set(id, (count.get(id) ?? 0) + 1)
        if (lead.etapa === "convertido") campaignOfLead.set(String(lead._id), id)
    }
    const quoteLeads = [...campaignOfLead.keys()].map((id) => new Types.ObjectId(id))
    const quotes = quoteLeads.length ? await Quote.find({ companyId, leadId: { $in: quoteLeads }, status: "aceita" }).select("leadId total").lean() : []
    for (const quote of quotes) {
        const id = campaignOfLead.get(String(quote.leadId))
        if (id) add(id, quote.total ?? 0)
    }
    return { leads: count, converted }
}

/** Clientes da campanha que entraram em opt-out depois do início do disparo. */
async function optOutsByCampaign(companyId: string, campaigns: CampaignRow[]): Promise<Map<string, number>> {
    const result = new Map<string, number>()
    const started = campaigns.filter((campaign) => campaign.disparo?.iniciadoEm)
    if (!started.length) return result
    const recipients = await CampaignRecipient.find({ companyId, campaignId: { $in: started.map((c) => c._id) } }).select("campaignId clientId").lean()
    const clients = await Client.find({ companyId, _id: { $in: [...new Set(recipients.map((r) => String(r.clientId)))].map((id) => new Types.ObjectId(id)) }, "optOut.em": { $ne: null } }).select("_id optOut").lean()
    const optOutAt = new Map(clients.map((client) => [String(client._id), client.optOut?.em ? new Date(client.optOut.em).getTime() : null]))
    const startOf = new Map(started.map((campaign) => [String(campaign._id), new Date(campaign.disparo.iniciadoEm!).getTime()]))
    const seen = new Set<string>()
    for (const recipient of recipients) {
        const at = optOutAt.get(String(recipient.clientId))
        const campaignId = String(recipient.campaignId)
        const key = `${campaignId}:${String(recipient.clientId)}`
        if (!at || seen.has(key) || at < (startOf.get(campaignId) ?? Infinity)) continue
        seen.add(key)
        result.set(campaignId, (result.get(campaignId) ?? 0) + 1)
    }
    return result
}

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 1000) / 10 : null)

export async function campaignsDashboard(ctx: CompanyContext, query: DashboardQuery, now = new Date()): Promise<CampaignsDashboardDto> {
    await dbConnect()
    const period = resolvePeriod(query, now)
    const filter: Record<string, unknown> = { companyId: ctx.companyId, ...inRange("createdAt", period.inicio, period.fim) }
    if (query.campanha?.length) filter._id = { $in: query.campanha.map((id) => new Types.ObjectId(id)) }
    // Os disparos valem pelo estado atual, não pela criação no período (#134); só o filtro de campanha se aplica.
    const dispatchFilter: Record<string, unknown> = { companyId: ctx.companyId, status: { $in: DISPATCH_STATUSES } }
    if (filter._id) dispatchFilter._id = filter._id
    const [campaigns, dispatching] = (await Promise.all([
        Campaign.find(filter).sort({ createdAt: -1 }).limit(200).select("_id codigo nome status disparo periodo metas whatsappNumberId template").lean(),
        Campaign.find(dispatchFilter).sort({ createdAt: -1 }).limit(50).select("_id codigo nome status disparo").lean(),
    ])) as [CampaignRow[], Pick<ICampaign, "_id" | "codigo" | "nome" | "status" | "disparo">[]]
    const costsVisible = ctx.can("dashboard.base") && ctx.can("dashboard.campaigns.costs")
    const ids = campaigns.map((campaign) => campaign._id)
    const [{ leads, converted }, optOuts, goals, agent, progress] = await Promise.all([
        convertedValue(ctx.companyId, ids),
        optOutsByCampaign(ctx.companyId, campaigns),
        financialGoalSummaries(ctx.companyId, campaigns, now),
        // Agente Vendedor por campanha (só com `sales_agent.view`; `null` sem a permissão).
        agentCampaignSummaries(ctx, ids.map(String)),
        progressByCampaign(ctx.companyId, campaigns.filter((campaign) => campaign.status !== "rascunho" && campaign.status !== "aguardando_aprovacao").map((campaign) => campaign._id), now),
    ])
    let costs: Map<string, RealCost> | null = null
    let custoParcial = false
    let custoIndisponivel: string | null = null
    if (costsVisible) {
        try {
            const real = await realCosts(ctx.companyId, campaigns, now)
            costs = real.costs
            custoParcial = real.parcial
            custoIndisponivel = [...real.warnings].join(" ") || null
        } catch (error) {
            loggerFor({ companyId: ctx.companyId }).warn({ err: error }, "[dashboard] Custo real das campanhas indisponível")
            custoIndisponivel = COST_UNAVAILABLE_MESSAGE
        }
    }
    return {
        // `sort` é estável: dentro do mesmo status mantém as mais recentes primeiro.
        ativas: [...dispatching]
            .sort((a, b) => DISPATCH_STATUSES.indexOf(a.status) - DISPATCH_STATUSES.indexOf(b.status))
            .map((campaign) => {
                const p = progress.get(String(campaign._id))
                return {
                    id: String(campaign._id),
                    codigo: campaign.codigo,
                    nome: campaign.nome,
                    status: campaign.status,
                    progresso: p ? { total: p.total, enviados: p.enviados, entregues: p.entregues, respostas: p.respostas, falhas: p.falhas } : null,
                    pausa: campaign.status === "pausada" && campaign.disparo?.pausa ? pauseReasonLabel(campaign.disparo.pausa.motivo) : null,
                    limitacao: campaign.disparo?.limitacao ? throttleReasonLabel(campaign.disparo.limitacao.motivo) : null,
                }
            }),
        tabela: campaigns.map((campaign) => {
            const id = String(campaign._id)
            const sent = progress.get(id)?.enviados ?? 0
            const custo = costs?.get(id) ?? null
            const valor = converted.get(id) ?? 0
            return {
                id,
                codigo: campaign.codigo,
                nome: campaign.nome,
                // Envios concluídos seguem "Ativa" até a data fim do período.
                status: campaignSituation(campaign.status, campaign.periodo?.fim),
                disparos: sent,
                taxaResposta: pct(progress.get(id)?.respostas ?? 0, sent),
                leads: leads.get(id) ?? 0,
                optOuts: optOuts.get(id) ?? 0,
                convertido: valor,
                metaFinanceira: goals.has(id) ? { progresso: goals.get(id)!.progresso, status: goals.get(id)!.status } : null,
                ...(agent ? { agenteAtendimentos: agent.get(id)?.atendimentos ?? null, agenteConversao: agent.get(id)?.taxaConversao ?? null } : {}),
                ...(costsVisible ? { custoReal: custo?.value ?? null, custoMoeda: custo?.currency ?? null, retorno: custo?.currency === "BRL" && custo.value > 0 ? Math.round((valor / custo.value) * 10) / 10 : null, taxaOptOut: pct(optOuts.get(id) ?? 0, sent) } : {}),
            }
        }),
        ...(costsVisible ? { custoIndisponivel, custoParcial } : {}),
    }
}
