import { Types, type PipelineStage } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AgentSession, type IAgentSession } from "@/lib/db/models/AgentSession"
import { Branch } from "@/lib/db/models/Branch"
import { Contact } from "@/lib/db/models/Contact"
import { ConversationEvent } from "@/lib/db/models/ConversationEvent"
import { ROBOT_REASON_LABELS, ROBOT_REASONS, type RobotReason } from "@/features/sales-agent/constants"
import { Quote } from "@/lib/db/models/Quote"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { loadDashboardSettings } from "@/features/dashboard-settings/services/dashboard-settings-service"
import { toSessionDto } from "@/features/sales-agent/services/session-service"
import type { AgentSessionDto } from "@/features/sales-agent/types"
import type { SalesAgentDashboardQuery, SalesAgentSessionsQuery } from "../schemas"
import type { AgentCampaignSummary, SalesAgentDashboardDto } from "../types"
import { resolvePeriod } from "../utils/period"
import { agentCampaignSummary, agentConversions, buildSalesAgentDashboard, inWindow, type AgentConversion, type AgentQuoteRow, type AgentSessionRow } from "../utils/sales-agent-aggregate"
import { agentSessionScopeStages, oid } from "./sales-agent-scope"

/**
 * Aba "Agente Vendedor" do dashboard (`sales_agent.view`): atendimentos do período com os filtros
 * do dashboard (período, campanha, filial) e os do agente (motivo, destino, cotação, segmento,
 * grupo), no escopo do perfil. Conversão e valor convertido seguem `sales-agent-aggregate.ts`.
 */

/** Limite de segurança por consulta (como na tela antiga). */
const MAX_ROWS = 20_000
const SESSION_FIELDS = { status: 1, quoteId: 1, leadId: 1, filialId: 1, campanhaId: 1, motivo: 1, destino: 1, segmento: 1, grupo: 1, jogadas: 1, iniciadoEm: 1, encerradoEm: 1 }

type Range = { inicio: Date | null; fim: Date }

const str = (value: unknown) => (value ? String(value) : null)

function toRow(doc: Partial<IAgentSession> & { _id: Types.ObjectId }): AgentSessionRow {
    return {
        id: String(doc._id),
        status: doc.status ?? "ativo",
        quoteId: str(doc.quoteId),
        leadId: str(doc.leadId),
        filialId: str(doc.filialId),
        campanhaId: str(doc.campanhaId),
        motivo: doc.motivo ?? null,
        destino: doc.destino?.tipo ?? null,
        segmento: doc.segmento ?? "prospect",
        grupo: doc.grupo ?? "jogadas",
        jogadas: (doc.jogadas ?? []).map((play) => ({ jogada: play.jogada, situacao: play.situacao })),
        iniciadoEm: new Date(doc.iniciadoEm ?? 0),
        encerradoEm: doc.encerradoEm ? new Date(doc.encerradoEm) : null,
    }
}

/** `$match` dos filtros de tela (sem a data): só restringem, nunca ampliam o escopo. */
export function agentFilterMatch(companyId: string, query: Partial<SalesAgentDashboardQuery>): Record<string, unknown> {
    const match: Record<string, unknown> = { companyId: oid(companyId) }
    if (query.campanha?.length) match.campanhaId = { $in: query.campanha.map(oid) }
    if (query.filial?.length) match.filialId = { $in: query.filial.map(oid) }
    if (query.motivo) match.motivo = query.motivo
    if (query.destino) match["destino.tipo"] = query.destino
    if (query.cotacao) match.quoteId = query.cotacao === "com" ? { $ne: null } : null
    if (query.segmento) match.segmento = query.segmento
    if (query.grupo) match.grupo = query.grupo
    return match
}

const dateMatch = (range: Range) => ({ iniciadoEm: { ...(range.inicio ? { $gte: range.inicio } : {}), $lte: range.fim } })

async function loadSessions(match: Record<string, unknown>, scope: PipelineStage[]): Promise<AgentSessionRow[]> {
    const docs = await AgentSession.aggregate<IAgentSession>([{ $match: match }, ...scope, { $limit: MAX_ROWS }, { $project: SESSION_FIELDS }])
    return docs.map(toRow)
}

/**
 * Cotações do agente aceitas na janela, atribuídas aos atendimentos que passam pelos filtros e pelo
 * escopo (mesmo que o atendimento tenha começado antes da janela).
 */
async function loadConversions(companyId: string, filterMatch: Record<string, unknown>, scope: PipelineStage[], window: Range): Promise<AgentConversion[]> {
    const quotes = (await Quote.find({
        companyId: oid(companyId),
        status: "aceita",
        aceitaEm: { ...(window.inicio ? { $gte: window.inicio } : {}), $lte: window.fim },
        $or: [{ origem: "agente" }, { envios: { $elemMatch: { userId: null } } }],
    })
        .select("_id leadId total origem aceitaEm createdAt envios.em envios.userId envios.validaAte")
        .limit(MAX_ROWS)
        .lean()) as Array<{ _id: Types.ObjectId; leadId?: Types.ObjectId | null; total?: number; origem?: "agente" | null; aceitaEm?: Date | null; createdAt?: Date | null; envios?: Array<{ em: Date; userId: Types.ObjectId | null; validaAte: Date | null }> }>
    if (quotes.length === 0) return []
    const rows: AgentQuoteRow[] = quotes.map((quote) => ({
        id: String(quote._id),
        leadId: str(quote.leadId),
        total: quote.total ?? 0,
        origem: quote.origem ?? null,
        aceitaEm: quote.aceitaEm ?? null,
        createdAt: quote.createdAt ?? null,
        envios: (quote.envios ?? []).map((send) => ({ em: send.em, userId: str(send.userId), validaAte: send.validaAte ?? null })),
    }))
    const leadIds = [...new Set(quotes.map((quote) => quote.leadId).filter(Boolean).map(String))].map(oid)
    const candidates = await loadSessions({ ...filterMatch, $or: [{ quoteId: { $in: quotes.map((quote) => quote._id) } }, { leadId: { $in: leadIds } }] }, scope)
    return agentConversions(rows, candidates)
}

const earliest = (a: Date | null, b: Date | null) => (!a || !b ? null : a.getTime() < b.getTime() ? a : b)

export async function salesAgentDashboard(ctx: CompanyContext, query: SalesAgentDashboardQuery, now = new Date()): Promise<SalesAgentDashboardDto> {
    await dbConnect()
    const settings = await loadDashboardSettings(ctx.companyId)
    const scope = await agentSessionScopeStages(ctx, settings.agenteVendedor.carteira)
    const period = resolvePeriod(query, now)
    const filterMatch = agentFilterMatch(ctx.companyId, query)
    const current: Range = { inicio: period.inicio, fim: period.fim }
    const previous: Range | null = period.anterior ? { inicio: period.anterior.inicio, fim: period.anterior.fim } : null

    const [sessions, previousSessions, conversions, robo] = await Promise.all([
        loadSessions({ ...filterMatch, ...dateMatch(current) }, scope),
        previous ? loadSessions({ ...filterMatch, ...dateMatch(previous) }, scope) : Promise.resolve(null),
        loadConversions(ctx.companyId, filterMatch, scope, { inicio: previous ? earliest(previous.inicio, current.inicio) : current.inicio, fim: current.fim }),
        loadRobotIgnored(ctx.companyId, query, scope, current),
    ])
    const branchIds = [...new Set(sessions.map((session) => session.filialId).filter((id): id is string => Boolean(id)))]
    const branches = new Map((await Branch.find({ companyId: ctx.companyId, _id: { $in: branchIds.map(oid) } }).select("_id nome").lean()).map((branch) => [String(branch._id), branch.nome as string]))
    // `periodo.fim` é exclusivo do anterior (início do atual): a conversão no instante exato fica no atual.
    const inPrevious = (date: Date) => previous !== null && inWindow(date, previous.inicio, previous.fim) && date.getTime() < (current.inicio?.getTime() ?? 0)

    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).debug({ atendimentos: sessions.length, conversoes: conversions.length }, "[dashboard] Aba Agente Atendente")
    const built = buildSalesAgentDashboard({
        sessions,
        conversions: conversions.filter((conversion) => inWindow(conversion.aceitaEm, current.inicio, current.fim)),
        previous: previous && previousSessions ? { sessions: previousSessions, conversions: conversions.filter((conversion) => inPrevious(conversion.aceitaEm)) } : null,
        inicio: current.inicio,
        fim: current.fim,
        branchName: (filialId) => (filialId ? (branches.get(filialId) ?? "Filial removida") : "Sem filial"),
    })
    return { ...built, robo }
}

/**
 * Mensagens de robô ignoradas no período (ZC-69, pills `agente_robo`). Projetadas no formato do atendimento (filial,
 * lead, sem destino) para passar pelos MESMOS estágios de escopo (filial e carteira). Sem atendimento, os filtros de
 * motivo, destino, cotação, segmento e grupo não se aplicam; mensagem de robô não é de campanha (com o filtro, zero).
 */
async function loadRobotIgnored(companyId: string, query: SalesAgentDashboardQuery, scope: PipelineStage[], range: Range): Promise<SalesAgentDashboardDto["robo"]> {
    if (query.campanha?.length) return { total: 0, motivos: [] }
    const rows = await ConversationEvent.aggregate<{ _id: string | null; total: number }>([
        { $match: { companyId: oid(companyId), tipo: "agente_robo", em: { ...(range.inicio ? { $gte: range.inicio } : {}), $lte: range.fim } } },
        { $project: { motivo: "$dados.motivo", filialId: { $toObjectId: "$dados.filialId" }, leadId: { $toObjectId: "$dados.leadId" }, destino: { userId: null } } },
        ...(query.filial?.length ? [{ $match: { filialId: { $in: query.filial.map(oid) } } }] : []),
        ...scope,
        { $group: { _id: "$motivo", total: { $sum: 1 } } },
    ])
    const motivos = rows
        .filter((row): row is { _id: RobotReason; total: number } => (ROBOT_REASONS as readonly unknown[]).includes(row._id))
        .map((row) => ({ motivo: row._id, label: ROBOT_REASON_LABELS[row._id], total: row.total }))
        .sort((a, b) => b.total - a.total)
    return { total: rows.reduce((sum, row) => sum + row.total, 0), motivos }
}

/** Lista de atendimentos (fim da aba), com os mesmos filtros e escopo dos blocos. */
export async function salesAgentSessionsList(ctx: CompanyContext, query: SalesAgentSessionsQuery, now = new Date()): Promise<{ items: AgentSessionDto[]; total: number }> {
    await dbConnect()
    const settings = await loadDashboardSettings(ctx.companyId)
    const scope = await agentSessionScopeStages(ctx, settings.agenteVendedor.carteira)
    const period = resolvePeriod(query, now)
    const [result] = await AgentSession.aggregate<{ rows: IAgentSession[]; total: Array<{ n: number }> }>([
        { $match: { ...agentFilterMatch(ctx.companyId, query), ...dateMatch({ inicio: period.inicio, fim: period.fim }) } },
        ...scope,
        { $sort: { iniciadoEm: -1 } },
        { $facet: { rows: [{ $skip: (query.page - 1) * query.limit }, { $limit: query.limit }], total: [{ $count: "n" }] } },
    ])
    const rows = result?.rows ?? []
    const contacts = new Map((await Contact.find({ companyId: ctx.companyId, _id: { $in: rows.map((row) => row.contactId) } }).select("nome").lean()).map((contact) => [String(contact._id), contact.nome]))
    return { items: await Promise.all(rows.map((row) => toSessionDto(row, contacts.get(String(row.contactId)) ?? "Contato"))), total: result?.total[0]?.n ?? 0 }
}

/**
 * O agente nas campanhas: atendimentos que começaram com a resposta do cliente a uma mensagem da
 * campanha (`AgentSession.campanhaId`). `null` sem `sales_agent.view`. Janela opcional (dias do
 * relatório) e filiais (filtro de tela).
 */
export async function agentCampaignSummaries(
    ctx: CompanyContext,
    campaignIds: readonly string[],
    options: { window?: Range | null; filial?: string[] } = {},
): Promise<Map<string, AgentCampaignSummary> | null> {
    if (!ctx.can("sales_agent.view")) return null
    const result = new Map<string, AgentCampaignSummary>()
    if (campaignIds.length === 0) return result
    await dbConnect()
    const settings = await loadDashboardSettings(ctx.companyId)
    const scope = await agentSessionScopeStages(ctx, settings.agenteVendedor.carteira)
    const filterMatch = agentFilterMatch(ctx.companyId, { campanha: [...campaignIds], filial: options.filial })
    const window = options.window ?? null
    const [sessions, conversions] = await Promise.all([
        loadSessions(window ? { ...filterMatch, ...dateMatch(window) } : filterMatch, scope),
        loadConversions(ctx.companyId, filterMatch, scope, window ?? { inicio: null, fim: new Date() }),
    ])
    for (const id of campaignIds) {
        const own = sessions.filter((session) => session.campanhaId === id)
        if (own.length === 0) continue
        result.set(id, agentCampaignSummary(own, conversions.filter((conversion) => conversion.session.campanhaId === id)))
    }
    return result
}
