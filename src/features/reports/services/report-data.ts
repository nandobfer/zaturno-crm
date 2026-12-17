import { Types } from "mongoose"
import type { CompanyContext } from "@/lib/auth/context"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Campaign } from "@/lib/db/models/Campaign"
import { Region } from "@/lib/db/models/Region"
import { memberNames } from "@/features/users/services/company-members"
import { myDay } from "@/features/dashboard/services/my-day"
import { myResults } from "@/features/dashboard/services/my-results"
import { team } from "@/features/dashboard/services/team"
import { results } from "@/features/dashboard/services/results"
import { base } from "@/features/dashboard/services/base-and-campaigns"
import { campaignsDashboard } from "@/features/dashboard/services/campaigns-dashboard"
import { campaignReport } from "@/features/dashboard/services/campaign-report"
import { salesAgentDashboard } from "@/features/dashboard/services/sales-agent-dashboard"
import { PERIOD_LABEL, resolvePeriod } from "@/features/dashboard/utils/period"
import type { DashboardQuery } from "@/features/dashboard/schemas"
import { listOpportunities } from "@/features/classificador/services/opportunities-service"
import { getIndicationResults } from "@/features/classificador/services/results-service"
import { INDICATION_LABELS, REPURCHASE_LABELS, type IndicationReason, type RepurchaseStatus } from "@/features/classificador/constants"
import type { OpportunitiesResponse, OpportunityDto } from "@/features/classificador/types"
import { HANDOFF_REASON_LABELS, SEGMENT_LABELS } from "@/features/sales-agent/constants"
import { REPORT_LIMITS, REPORT_TITLE } from "../constants"
import type { ReportPdfRequest, ReportSpreadsheetRequest } from "../schemas"
import type { ReportFilterLine, ReportModel } from "../types"
import { buildBase, buildCampaignReport, buildCampaigns, buildMyDay, buildMyResults, buildResults, buildSalesAgent, buildTeam, type BuiltReport, type StageLabelMap } from "../builders/dashboard"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { buildIndicationResults, buildOpportunities } from "../builders/classificador"
import { buildCustom } from "../builders/custom"
import { formatDayBr, isoDayBr } from "../utils/format"

/** Pedido de qualquer formato (PDF ou planilha): os mesmos tipos e filtros. */
export type ReportRequest = ReportPdfRequest | ReportSpreadsheetRequest
type Interval = ReportModel["intervalo"]

/**
 * Dados do relatório (ZC-30): cada tipo pronto chama o MESMO serviço da rota do dashboard (ou do Classificador), com a
 * mesma query já validada pelo schema da rota — por isso o número do PDF é o da tela. Os filtros viram texto
 * legível (nomes de filiais, campanhas, regionais e vendedores, sempre da empresa resolvida).
 */

const isId = (value: string) => Types.ObjectId.isValid(value) && /^[a-f0-9]{24}$/i.test(value)

async function namesOf(model: "branch" | "campaign" | "region" | "user", companyId: string, values: readonly string[] | undefined, none: string): Promise<string | null> {
    if (!values?.length) return null
    const ids = values.filter(isId)
    const labels = new Map<string, string>()
    if (ids.length) {
        if (model === "branch") (await Branch.find({ _id: { $in: ids }, companyId }).select("nome").lean<Array<{ _id: unknown; nome: string }>>()).forEach((row) => labels.set(String(row._id), row.nome))
        if (model === "campaign") (await Campaign.find({ _id: { $in: ids }, companyId }).select("codigo nome").lean<Array<{ _id: unknown; codigo: string; nome: string }>>()).forEach((row) => labels.set(String(row._id), `${row.codigo} · ${row.nome}`))
        if (model === "region") (await Region.find({ _id: { $in: ids }, companyId }).select("nome").lean<Array<{ _id: unknown; nome: string }>>()).forEach((row) => labels.set(String(row._id), row.nome))
        if (model === "user") (await memberNames(companyId)).forEach((nome, id) => ids.includes(id) && labels.set(id, nome))
    }
    return values.map((value) => (value === "sem" ? none : (labels.get(value) ?? "não encontrado"))).join(", ")
}

/** Período do dashboard em texto: rótulo e os dias (Brasília). */
export function dashboardPeriodText(query: Pick<DashboardQuery, "periodo" | "de" | "ate">, now = new Date()): string {
    const resolved = resolvePeriod({ periodo: query.periodo, de: query.de ?? null, ate: query.ate ?? null }, now)
    if (!resolved.inicio) return query.periodo === "personalizado" && query.ate ? `Até ${formatDayBr(resolved.fim)}` : PERIOD_LABEL.todo
    const range = `${formatDayBr(resolved.inicio)} a ${formatDayBr(resolved.fim)}`
    return query.periodo === "personalizado" ? range : `${PERIOD_LABEL[query.periodo]} · ${range}`
}

/** Intervalo do dashboard em dias de Brasília (`todo` e personalizado sem início: sem recorte). */
export function dashboardInterval(query: Pick<DashboardQuery, "periodo" | "de" | "ate">, now = new Date()): Interval {
    const resolved = resolvePeriod({ periodo: query.periodo, de: query.de ?? null, ate: query.ate ?? null }, now)
    if (!resolved.inicio) return null
    const de = isoDayBr(resolved.inicio)
    const ate = isoDayBr(resolved.fim)
    return de && ate ? { de, ate } : null
}

const dayRange = (period: { de: string; ate: string } | null | undefined) => (period ? `${formatDayBr(period.de)} a ${formatDayBr(period.ate)}` : null)
const dayInterval = (period: { de: string; ate: string } | null | undefined): Interval => {
    const de = period ? isoDayBr(period.de) : null
    const ate = period ? isoDayBr(period.ate) : null
    return de && ate ? { de, ate } : null
}

async function filterLines(ctx: CompanyContext, request: ReportRequest): Promise<ReportFilterLine[]> {
    const companyId = ctx.companyId
    const lines: Array<[string, string | null]> = []
    const r = request as Record<string, unknown>
    const list = (key: string) => (Array.isArray(r[key]) ? (r[key] as string[]) : undefined)
    lines.push(["Campanhas", await namesOf("campaign", companyId, list("campanha"), "Sem campanha")])
    lines.push(["Regionais", await namesOf("region", companyId, list("regional"), "Sem regional")])
    lines.push(["Filiais", await namesOf("branch", companyId, list("filial"), "Sem filial")])
    lines.push(["Vendedores", await namesOf("user", companyId, list("vendedor"), "Sem vendedor")])
    if (request.relatorio === "agente_vendedor") {
        if (request.motivo) lines.push(["Motivo de repasse", HANDOFF_REASON_LABELS[request.motivo]])
        if (request.destino) lines.push(["Destino", request.destino === "bolsao" ? "Bolsão" : "Vendedor"])
        if (request.cotacao) lines.push(["Cotação", request.cotacao === "com" ? "Com cotação" : "Sem cotação"])
        if (request.segmento) lines.push(["Segmento", SEGMENT_LABELS[request.segmento]])
        if (request.grupo) lines.push(["Grupo", request.grupo === "controle" ? "Controle" : "Jogadas"])
    }
    if (request.relatorio === "classificador_oportunidades" || request.relatorio === "classificador_resultados") {
        if (request.classe?.length) lines.push(["Classes", request.classe.join(", ")])
    }
    if (request.relatorio === "classificador_oportunidades" && request.recompra?.length) lines.push(["Recompra", request.recompra.map((item) => REPURCHASE_LABELS[item as RepurchaseStatus]).join(", ")])
    if (request.relatorio === "classificador_resultados" && request.motivo?.length) lines.push(["Motivos", request.motivo.map((item) => INDICATION_LABELS[item as IndicationReason]).join(", ")])
    return lines.filter((line): line is [string, string] => Boolean(line[1])).map(([rotulo, valor]) => ({ rotulo, valor }))
}

/** Lê as oportunidades em páginas até o limite do relatório. */
async function allOpportunities(ctx: CompanyContext, request: Extract<ReportRequest, { relatorio: "classificador_oportunidades" }>, limit: number): Promise<{ items: OpportunityDto[]; total: number; totais: OpportunitiesResponse["totais"] }> {
    const items: OpportunityDto[] = []
    let offset: number | null = 0
    let total = 0
    let totais: OpportunitiesResponse["totais"] = []
    while (offset !== null && items.length < limit) {
        const page = await listOpportunities(ctx, { classe: request.classe, recompra: request.recompra, filial: request.filial, vendedor: request.vendedor, offset, limit: 200 })
        total = page.total
        totais = page.totais
        items.push(...page.items)
        offset = page.nextOffset
    }
    return { items: items.slice(0, limit), total, totais }
}

const dashboardQuery = (request: DashboardQuery): DashboardQuery => ({ periodo: request.periodo, de: request.de, ate: request.ate, campanha: request.campanha, filial: request.filial })

/** Nome de cada coluna do quadro da empresa (chave → nome), para os relatórios que citam a etapa. */
const stageLabels = async (companyId: string): Promise<StageLabelMap> => Object.fromEntries((await getFunnelBoard(companyId)).colunas.map((column) => [column.key, column.nome]))

interface BuildOptions {
    /** Linhas lidas no máximo nos tipos paginados (PDF: 2.000; planilha: 5.000). */
    linhasPaginadas?: number
}

/** Monta o modelo do relatório pedido (a permissão do tipo já foi conferida pelo serviço). */
export async function buildReportModel(ctx: CompanyContext, request: ReportRequest, now = new Date(), options: BuildOptions = {}): Promise<ReportModel> {
    await dbConnect()
    let built: BuiltReport
    let periodo: string | null = null
    let intervalo: Interval = null
    const permissoesExtras: PermissionKey[] = []
    switch (request.relatorio) {
        case "meu_dia":
            built = buildMyDay(await myDay(ctx, dashboardQuery(request)))
            periodo = dashboardPeriodText(request, now)
            break
        case "meus_resultados":
            built = buildMyResults(await myResults(ctx, dashboardQuery(request)))
            periodo = dashboardPeriodText(request, now)
            break
        case "time":
            built = buildTeam(await team(ctx, dashboardQuery(request)), await stageLabels(ctx.companyId))
            periodo = dashboardPeriodText(request, now)
            break
        case "resultados":
            built = buildResults(await results(ctx, dashboardQuery(request)), await stageLabels(ctx.companyId))
            periodo = dashboardPeriodText(request, now)
            break
        case "base":
            built = buildBase(await base(ctx, dashboardQuery(request)))
            periodo = dashboardPeriodText(request, now)
            break
        case "campanhas":
            built = buildCampaigns(await campaignsDashboard(ctx, dashboardQuery(request)))
            periodo = dashboardPeriodText(request, now)
            break
        case "relatorio_campanha": {
            const dto = await campaignReport(ctx, { campanhaId: request.campanhaId, de: request.de, ate: request.ate, regional: request.regional, filial: request.filial, vendedor: request.vendedor })
            built = buildCampaignReport(dto, await stageLabels(ctx.companyId))
            periodo = dayRange(dto.periodo ?? dto.vigencia)
            intervalo = dayInterval(dto.periodo ?? dto.vigencia)
            // O ranking só vem com `dashboard.ranking`: o arquivo passa a exigi-la também no download (ZC-89).
            if (dto.ranking) permissoesExtras.push("dashboard.ranking")
            break
        }
        case "agente_vendedor": {
            const { periodo: p, de, ate, campanha, filial, motivo, destino, cotacao, segmento, grupo } = request
            built = buildSalesAgent(await salesAgentDashboard(ctx, { periodo: p, de, ate, campanha, filial, motivo, destino, cotacao, segmento, grupo }))
            periodo = dashboardPeriodText(request, now)
            break
        }
        case "classificador_oportunidades": {
            const { items, total, totais } = await allOpportunities(ctx, request, options.linhasPaginadas ?? REPORT_LIMITS.linhasPaginadas)
            built = buildOpportunities(items, total, totais)
            break
        }
        case "classificador_resultados": {
            const dto = await getIndicationResults(ctx, { de: request.de, ate: request.ate, campanha: request.campanha, motivo: request.motivo, classe: request.classe }, now)
            built = buildIndicationResults(dto)
            periodo = dayRange(dto.periodo)
            intervalo = dayInterval(dto.periodo)
            break
        }
        case "personalizado":
            built = buildCustom(request.secoes)
            if ("de" in request && request.de) intervalo = { de: request.de, ate: request.ate ?? request.de }
            // Sem descrição explícita, o período vem das datas informadas (o mesmo do nome do arquivo, ZC-89).
            periodo = request.periodoDescricao || (intervalo ? (intervalo.de === intervalo.ate ? formatDayBr(intervalo.de) : dayRange(intervalo)) : null)
            break
    }
    if (DASHBOARD_PERIOD_TYPES.has(request.relatorio)) intervalo = dashboardInterval(request as DashboardQuery, now)
    const titulo = request.titulo?.trim() || built.titulo || REPORT_TITLE[request.relatorio]
    return { tipo: request.relatorio, titulo, periodo, intervalo, filtros: await filterLines(ctx, request), secoes: built.secoes, resumo: built.resumo, permissoesExtras }
}

/** Tipos cujo período é o do dashboard (`periodo`/`de`/`ate`). */
const DASHBOARD_PERIOD_TYPES: ReadonlySet<ReportRequest["relatorio"]> = new Set(["meu_dia", "meus_resultados", "time", "resultados", "base", "campanhas", "agente_vendedor"])
