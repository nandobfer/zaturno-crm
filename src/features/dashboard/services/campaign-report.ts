import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Campaign, type ICampaign } from "@/lib/db/models/Campaign"
import type { CompanyContext } from "@/lib/auth/context"
import { restrictedValues, scopeMatcher } from "@/lib/permissions/scope-match"
import { campaignScopeFilter } from "@/features/campaigns/services/campaign-service"
import { loadCampaignClientRows, type CampaignClientRow } from "@/features/campaigns/services/campaign-client-rows"
import { loadDashboardSettings } from "@/features/dashboard-settings/services/dashboard-settings-service"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { campaignGoalTiming } from "@/features/campaigns/services/campaign-goal-timing"
import { goalActuals, goalAuthors, goalProgress } from "@/features/campaigns/utils/goal-progress"
import { brasiliaDayEnd } from "@/features/offers/constants"
import type { CampaignReportQuery } from "../schemas"
import type { CampaignReportDto, CampaignReportGoalDto, CampaignReportOptionDto, ReportFilterOptions, ReportFilters } from "../types"
import { goalBreakdown } from "../utils/goal-breakdown"
import { aggregateReport, buildRanking, clampPeriod, dayKeyBr, endOfDayKey, startOfDayKey } from "../utils/campaign-report-aggregate"
import { matchesFilters, sanitizeFilters } from "../utils/campaign-report-filters"
import { agentCampaignSummaries } from "./sales-agent-dashboard"
import { orderedColumns } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"

/**
 * Aba "Por campanha" do dashboard: o resultado de UMA campanha já disparada, no escopo do usuário
 * (`dashboard.view`: empresa, filial e carteira) e nos filtros de regional → filial → vendedor.
 * O ranking é a exceção controlada à carteira (`dashboard.ranking`): todos os vendedores, só nome
 * e resultado; em "Minhas filiais" respeita regional/filial e ignora o filtro de vendedor.
 * Nunca devolve nome nem documento de cliente.
 */

export const REPORT_SCOPE_FIELDS = { filial: "filialId", carteira: "vendedorId" } as const

const option = (campaign: Pick<ICampaign, "_id" | "codigo" | "nome" | "status" | "disparo">): CampaignReportOptionDto => ({
    id: String(campaign._id),
    codigo: campaign.codigo,
    nome: campaign.nome,
    status: campaign.status,
    inicio: (campaign.disparo?.iniciadoEm ?? new Date()).toISOString(),
    fim: campaign.disparo?.concluidoEm ? campaign.disparo.concluidoEm.toISOString() : null,
})

/** Campanhas já disparadas que o usuário vê, da mais recente para a mais antiga. */
export async function listReportCampaigns(ctx: CompanyContext): Promise<CampaignReportOptionDto[]> {
    await dbConnect()
    const campaigns = (await Campaign.find({ ...(await campaignScopeFilter(ctx)), "disparo.iniciadoEm": { $ne: null } })
        .select("codigo nome status disparo.iniciadoEm disparo.concluidoEm")
        .sort({ "disparo.iniciadoEm": -1 })
        .limit(200)
        .lean()) as ICampaign[]
    return campaigns.map(option)
}

const filtersOf = (query: { regional?: string[]; filial?: string[]; vendedor?: string[] }): ReportFilters => ({
    regional: query.regional ?? [],
    filial: query.filial ?? [],
    vendedor: query.vendedor ?? [],
})

const sellerNames = (rows: readonly CampaignClientRow[]) => userDisplayNames(new Set(rows.map((row) => row.vendedorId).filter((id): id is string => Boolean(id))))

const EMPTY_OPTIONS = { regionais: [], filiais: [], vendedores: [], vendedorVisivel: false }

export async function campaignReport(ctx: CompanyContext, query: CampaignReportQuery, now = new Date()): Promise<CampaignReportDto> {
    const campanhas = await listReportCampaigns(ctx)
    const campanha = campanhas.find((item) => item.id === query.campanhaId) ?? campanhas[0] ?? null
    if (!campanha) {
        return { campanhas, campanha: null, vigencia: null, periodo: null, filtros: filtersOf({}), opcoes: EMPTY_OPTIONS, indicadoresVolume: [], relatorio: null, ranking: null, metas: null }
    }

    const settings = await loadDashboardSettings(ctx.companyId)
    const data = await loadCampaignClientRows(ctx.companyId, new Types.ObjectId(campanha.id), settings, now)
    const scope = await ctx.scope("dashboard.view")
    const scoped = data.rows.filter(scopeMatcher<CampaignClientRow>(scope, REPORT_SCOPE_FIELDS))
    const sellers = await sellerNames(data.rows)
    const sellerFilter = restrictedValues(scope, "carteira") === null
    const { filtros, opcoes } = sanitizeFilters(filtersOf(query), scoped, { branches: data.branches, regions: data.regions, sellers }, sellerFilter)
    const rows = scoped.filter((row) => matchesFilters(row, filtros))

    const vigencia = { de: dayKeyBr(new Date(campanha.inicio)), ate: dayKeyBr(campanha.fim ? new Date(campanha.fim) : now) }
    const periodo = clampPeriod({ de: query.de, ate: query.ate }, vigencia)
    const range = periodo ? { inicio: startOfDayKey(periodo.de), fim: endOfDayKey(periodo.ate) } : null

    let ranking: CampaignReportDto["ranking"] = null
    if (ctx.can("dashboard.ranking")) {
        const myBranches = restrictedValues(scope, "filial")
        const mine = myBranches ? new Set(myBranches) : null
        const options = { periodo: range, sellers, meId: ctx.auth.subjectId }
        ranking = {
            podeAlternar: mine !== null,
            filiais: mine ? buildRanking(data.rows.filter((row) => row.filialId !== null && mine.has(row.filialId) && matchesFilters(row, filtros, { ignoreSeller: true })), options) : null,
            empresa: buildRanking(data.rows, options),
        }
    }

    // Agente Vendedor nesta campanha (`sales_agent.view`): recorte de dias e filiais do relatório.
    const agentBranches = filtros.filial.filter((id) => Types.ObjectId.isValid(id))
    const agentSummary = await agentCampaignSummaries(ctx, [campanha.id], { window: range, filial: agentBranches.length ? agentBranches : undefined })

    return {
        campanhas,
        campanha,
        vigencia,
        periodo,
        filtros,
        opcoes,
        agente: agentSummary?.get(campanha.id) ?? null,
        indicadoresVolume: settings.indicadoresVolume.filter((item) => item.ativo).map(({ id, nome, unidade }) => ({ id, nome, unidade })),
        relatorio: aggregateReport(rows, { periodo: range, vigencia, sellers, prazoHoras: settings.prazoNaoEntregueHoras, etapas: orderedColumns(await getFunnelBoard(ctx.companyId)).map((column) => column.key) }),
        ranking,
        metas: await reportGoals(ctx, { ...data, campaignId: new Types.ObjectId(campanha.id) }, { filtros, opcoes, sellers }, now),
    }
}

/**
 * Metas da campanha INTEIRA (todas as linhas, não só as do escopo/filtros): os filtros só
 * destacam o detalhamento e calculam o "Filtro atual". Por vendedor só com `dashboard.ranking`.
 */
async function reportGoals(
    ctx: CompanyContext,
    data: { rows: CampaignClientRow[]; branches: Map<string, { nome: string; cidade: string; uf: string; regionalId: string | null }>; campaignId: Types.ObjectId },
    view: { filtros: ReportFilters; opcoes: ReportFilterOptions; sellers: Map<string, string> },
    now: Date,
): Promise<CampaignReportGoalDto[] | null> {
    const campaign = (await Campaign.findOne({ companyId: ctx.companyId, _id: data.campaignId }).select("status periodo metas agenda publicoEstimado disparo.planoEnvio").lean()) as ICampaign | null
    const metas = campaign?.metas ?? []
    if (!campaign || !metas.length) return null
    const [timing, names] = await Promise.all([campaignGoalTiming(ctx, campaign, now), userDisplayNames(goalAuthors(metas))])
    const periodoFim = campaign.periodo?.fim ? brasiliaDayEnd(campaign.periodo.fim) : null
    const progress = goalProgress(metas, goalActuals(data.rows, periodoFim), timing, names)
    const includeSellers = ctx.can("dashboard.ranking")
    return progress.map((goal) => ({
        ...goal,
        detalhe:
            goal.metrica === "financeira" || goal.metrica === "conversao"
                ? goalBreakdown(data.rows, goal.metrica, { periodoFim, filtros: view.filtros, opcoes: view.opcoes, branches: data.branches, sellers: view.sellers, includeSellers })
                : null,
    }))
}
