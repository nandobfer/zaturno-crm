import { Types } from "mongoose"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client, type IClient } from "@/lib/db/models/Client"
import { Lead } from "@/lib/db/models/Lead"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { LeadStage } from "@/features/funnel/constants"
import { brasiliaDay } from "@/features/offers/constants"
import { clientNextSteps, clientsWithOverdueTasks } from "@/features/agenda/services/client-next-step"
import { PURCHASE_STATUSES, type PurchaseStatus } from "../constants"
import type { PortfolioQuery } from "../schemas"
import type { PortfolioItemDto, PortfolioResponse } from "../types"
import { getVisitSettings } from "@/features/visits/services/visit-settings-service"
import { overdueVisitFilter, visitCycleBadge } from "@/features/visits/utils/visit-cycle"
import { CLIENT_SCOPE_FIELDS, clientScopeFilter } from "./client-access"
import { clientSearchFilter } from "./client-search"
import { clientPurchaseStatus, getPurchaseRules, purchaseStatusFilter, usesRiskBand, type PurchaseRules } from "./purchase-status-service"
import { activeClassificador } from "@/features/classificador/services/settings-store"
import { badgeOf, classFilter, repurchaseFilter } from "@/features/classificador/utils/client-classificador"
import { coveredTitularIds } from "@/lib/auth/coverage-scope"
import { getReturnSettings } from "@/features/portfolios/services/settings-service"
import { portfolioBadges } from "@/features/portfolios/services/portfolio-badges"
import { warningFilter } from "@/features/portfolios/utils/return-rule"
import { importanceFilter, importanceOf } from "@/features/client-importance/utils/importance"
import { getImportanceSettings } from "@/features/client-importance/services/importance-service"

/**
 * Minha carteira (issue #49).
 * - "Minha": os clientes em que a pessoa (`subjectId`, que respeita o "visualizar como") é o
 *   vendedor, nas filiais do escopo. Clientes sem vendedor ficam na aba Bolsão.
 * - "Da equipe": quem não tem a carteira restrita em `clients.view` vê os clientes COM vendedor das
 *   filiais do escopo (gerente: as dele; Diretoria: a empresa toda). Carteira restrita → 403.
 * Ordem "Prioridade": primeiro os clientes com tarefa atrasada (issue #89, desligado em Configurações ›
 * Carteira › Importância); depois Em risco e os demais pela Importância (Alta → Sem compra, issue #87),
 * com a compra mais antiga primeiro. A página atravessa os grupos (cada um é um filtro). Cada item traz
 * o "Próximo passo".
 */

export const portfolioTeamForbidden = () => new DomainError(403, "Você não tem permissão para ver a carteira da equipe", "PORTFOLIO_TEAM_FORBIDDEN")

type Filter = Record<string, unknown>
type Sort = Record<string, 1 | -1>

/** Um trecho da lista ordenada: os clientes do trecho vêm todos antes dos do trecho seguinte. */
interface Segment {
    filter: Filter
    sort: Sort
}

/** A pessoa não tem a carteira restrita em `clients.view` (pode ver "Da equipe"). */
export async function canSeeTeamPortfolio(ctx: CompanyContext): Promise<boolean> {
    const scope = await ctx.scope("clients.view")
    if (!scope.allowed) return false
    const carteira = scope.dimensions.carteira
    return !carteira || carteira.kind === "global"
}

/**
 * Carteira "Minha": os clientes em que a pessoa (`subjectId`) é o vendedor, mais os dos titulares cobertos hoje
 * (issue #88), nas filiais do escopo. Também usada pelo "Quem atender hoje" do Meu dia (issue #90).
 */
export async function myPortfolioFilter(ctx: CompanyContext): Promise<Filter> {
    const byBranch = await ctx.scopedFilter("clients.view", { filial: CLIENT_SCOPE_FIELDS.filial })
    const titulares = await coveredTitularIds(ctx.companyId, ctx.auth.subjectId)
    const owners = [ctx.auth.subjectId, ...titulares].map((id) => new Types.ObjectId(id))
    return { ...byBranch, vendedorId: owners.length === 1 ? owners[0] : { $in: owners } }
}

async function baseFilter(ctx: CompanyContext, query: PortfolioQuery): Promise<Filter> {
    if (query.visao === "minha") return myPortfolioFilter(ctx)
    const scoped = await clientScopeFilter(ctx)
    const vendedores = (query.vendedor ?? []).map((id) => new Types.ObjectId(id))
    // Filtro de vendedor só restringe, dentro dos clientes com vendedor.
    return { $and: [scoped, { vendedorId: vendedores.length ? { $in: vendedores } : { $ne: null } }] }
}

const BY_NAME: Sort = { razaoSocial: 1, _id: 1 }
const OLDEST_PURCHASE: Sort = { ultimaCompraEm: 1, _id: 1 }
/** Prioridade (issue #88): no empate, quem está há mais tempo sem contato. */
const PRIORITY_PURCHASE: Sort = { ultimaCompraEm: 1, carteiraContatoEm: 1, _id: 1 }
const PRIORITY_NO_PURCHASE: Sort = { carteiraContatoEm: 1, razaoSocial: 1, _id: 1 }
/** Em risco (issue #87): a importância (Alta → Sem compra) e depois a compra mais antiga. */
const PRIORITY_AT_RISK: Sort = { "importancia.ordem": 1, ultimaCompraEm: 1, carteiraContatoEm: 1, _id: 1 }
const BY_REVENUE: Sort = { "importancia.faturamento12m": -1, razaoSocial: 1, _id: 1 }

/**
 * Trechos da Prioridade sem tarefa atrasada (issue #87): Em risco primeiro (pela importância); depois os
 * demais, um trecho por importância (Alta → Sem compra), cada um com a compra mais antiga primeiro. Em
 * "Sem compra" (sem faturamento em 12 meses), quem tem compra registrada vem antes de "Sem registro".
 * Cliente ainda sem cálculo conta como Sem compra.
 */
function prioritySegments(rules: PurchaseRules, statuses: readonly PurchaseStatus[], now: Date): Segment[] {
    const segments: Segment[] = []
    if (statuses.includes("em_risco")) segments.push({ filter: purchaseStatusFilter(rules, ["em_risco"], now), sort: PRIORITY_AT_RISK })
    const others = statuses.filter((status) => status !== "em_risco")
    if (!others.length) return segments
    const status = purchaseStatusFilter(rules, others, now)
    for (const nivel of ["alta", "media", "baixa"] as const) segments.push({ filter: { $and: [status, { "importancia.nivel": nivel }] }, sort: PRIORITY_PURCHASE })
    const noRevenue = { "importancia.nivel": { $in: ["sem_compra", null] } }
    segments.push({ filter: { $and: [status, noRevenue, { ultimaCompraEm: { $ne: null } }] }, sort: PRIORITY_PURCHASE })
    segments.push({ filter: { $and: [status, noRevenue, { ultimaCompraEm: null }] }, sort: PRIORITY_NO_PURCHASE })
    return segments
}

export function segmentsFor(query: PortfolioQuery, rules: PurchaseRules, statuses: readonly PurchaseStatus[], now: Date, overdue: readonly Types.ObjectId[]): Segment[] {
    const partial = statuses.length < PURCHASE_STATUSES.length
    if (query.ordem === "prioridade") {
        const byStatus = prioritySegments(rules, statuses, now)
        if (!overdue.length) return byStatus
        // Com tarefa atrasada primeiro (issue #89); os demais trechos ficam sem esses clientes.
        const late: Segment = { filter: { $and: [{ _id: { $in: [...overdue] } }, ...(partial ? [purchaseStatusFilter(rules, statuses, now)] : [])] }, sort: PRIORITY_PURCHASE }
        return [late, ...byStatus.map((segment) => ({ ...segment, filter: { $and: [segment.filter, { _id: { $nin: [...overdue] } }] } }))]
    }
    const status: Filter[] = partial ? [purchaseStatusFilter(rules, statuses, now)] : []
    if (query.ordem === "nome") return [{ filter: status.length ? { $and: status } : {}, sort: BY_NAME }]
    // "Faturamento em 12 meses" (issue #87): do maior para o menor; sem faturamento no fim, pelo nome.
    if (query.ordem === "faturamento") return [{ filter: status.length ? { $and: status } : {}, sort: BY_REVENUE }]
    // "Última compra (mais antiga)": quem tem compra, da mais antiga para a mais nova; depois "Sem registro".
    return [
        { filter: { $and: [...status, { ultimaCompraEm: { $ne: null } }] }, sort: OLDEST_PURCHASE },
        { filter: { $and: [...status, { ultimaCompraEm: null }] }, sort: BY_NAME },
    ]
}

/** Página (`offset`/`limit`) de uma lista feita de trechos em sequência. */
async function pageAcrossSegments(base: Filter, segments: Segment[], offset: number, limit: number): Promise<{ rows: IClient[]; total: number }> {
    const filters = segments.map((segment) => ({ $and: [base, segment.filter] }))
    const counts = await Promise.all(filters.map((filter) => Client.countDocuments(filter)))
    const rows: IClient[] = []
    let skip = offset
    for (let index = 0; index < segments.length && rows.length < limit; index += 1) {
        const count = counts[index]!
        if (skip >= count) {
            skip -= count
            continue
        }
        const found = (await Client.find(filters[index]!).sort(segments[index]!.sort).skip(skip).limit(limit - rows.length).lean()) as IClient[]
        rows.push(...found)
        skip = 0
    }
    return { rows, total: counts.reduce((sum, count) => sum + count, 0) }
}

/** Lead em andamento de cada cliente da página (na empresa toda: o cliente só pode ter um). */
export async function openLeads(companyId: string, clientIds: Types.ObjectId[]): Promise<Map<string, { id: string; etapa: LeadStage }>> {
    if (!clientIds.length) return new Map()
    const leads = await Lead.find({ companyId: new Types.ObjectId(companyId), clientId: { $in: clientIds }, ...OPEN_LEAD_FILTER })
        .select("_id clientId etapa")
        .lean()
    return new Map(leads.map((lead) => [String(lead.clientId), { id: String(lead._id), etapa: lead.etapa as LeadStage }]))
}

export async function listPortfolio(ctx: CompanyContext, query: PortfolioQuery, now: Date = new Date()): Promise<PortfolioResponse> {
    await dbConnect()
    const podeVerEquipe = await canSeeTeamPortfolio(ctx)
    if (query.visao === "equipe" && !podeVerEquipe) throw portfolioTeamForbidden()

    const scope = await baseFilter(ctx, query)
    const and: Filter[] = [scope]
    const search = await clientSearchFilter(ctx.companyId, query.busca)
    if (search) and.push(search)
    // Agente Classificador: selo e filtros de classe e recompra só com ele ligado.
    const classificador = await activeClassificador(ctx.companyId)
    if (classificador) {
        const byClass = query.classe?.length ? classFilter(query.classe, new Set(classificador.classes.map((item) => item.id))) : null
        const byRepurchase = repurchaseFilter(query.recompra ?? [])
        if (byClass) and.push(byClass)
        if (byRepurchase) and.push(byRepurchase)
    }
    // Importância do cliente (issue #87).
    const byImportance = importanceFilter(query.importancia)
    if (byImportance) and.push(byImportance)
    const today = brasiliaDay(now)
    const onlyLate = Boolean(query.alerta?.includes("tarefa_atrasada"))
    // Tarefa atrasada no topo da Prioridade: configurável na aba Carteira › Importância (padrão: ligado).
    const latePriority = query.ordem === "prioridade" && (await getImportanceSettings(ctx.companyId)).atrasadasPrimeiro
    const overdue = latePriority || onlyLate ? await clientsWithOverdueTasks(ctx, query.visao, today) : []
    if (onlyLate) and.push({ _id: { $in: overdue } })
    // Devolução ao Bolsão (issue #88): "Perto de voltar ao Bolsão" e os selos.
    const returnSettings = await getReturnSettings(ctx.companyId)
    const warning = warningFilter(returnSettings, now)
    if (query.alerta?.includes("perto_bolsao")) and.push(warning ?? { _id: null })
    // Visitas e check-in (issue #51): "Visita vencida" (inclui nunca visitado), só com Visitas ligado.
    const visits = await getVisitSettings(ctx.companyId)
    if (query.alerta?.includes("visita_vencida")) and.push(visits.ativo ? overdueVisitFilter(visits.ciclo, now) : { _id: null })
    const base = and.length === 1 ? and[0]! : { $and: and }

    const rules = await getPurchaseRules(ctx.companyId)
    // Sem a faixa "Em risco" em nenhuma regra, `em_risco` (ex.: link antigo) é ignorado, como na lista de Clientes.
    const faixaEmRisco = usesRiskBand(rules)
    const available = faixaEmRisco ? PURCHASE_STATUSES : PURCHASE_STATUSES.filter((status) => status !== "em_risco")
    const chosen = available.filter((status) => query.compras?.includes(status))
    const statuses = chosen.length ? chosen : available

    const { rows, total } = await pageAcrossSegments(base, segmentsFor(query, rules, statuses, now, onlyLate || !latePriority ? [] : overdue), query.offset, query.limit)
    const [branches, sellers, leads, nextSteps, badges] = await Promise.all([
        Branch.find({ companyId: ctx.companyId, _id: { $in: rows.flatMap((client) => (client.filialId ? [client.filialId] : [])) } }).select("nome").lean(),
        query.visao === "equipe" ? userDisplayNames(rows.map((client) => client.vendedorId ?? null)) : Promise.resolve(new Map<string, string>()),
        openLeads(ctx.companyId, rows.map((client) => client._id as Types.ObjectId)),
        clientNextSteps(ctx, query.visao, rows.map((client) => client._id as Types.ObjectId), today, now),
        portfolioBadges(ctx.companyId, rows, returnSettings, now),
    ])
    // Faixa "{n} clientes voltam ao Bolsão em breve" (toda a carteira da visão, sem os filtros da tela).
    const pertoDoBolsao = warning ? await Client.countDocuments({ $and: [scope, warning] }) : 0
    const branchNames = new Map(branches.map((branch) => [String(branch._id), branch.nome as string]))

    const items: PortfolioItemDto[] = rows.map((client) => {
        const vendedorId = client.vendedorId ? String(client.vendedorId) : null
        return {
            id: String(client._id),
            razaoSocial: client.razaoSocial,
            nomeFantasia: client.nomeFantasia ?? null,
            cidade: client.cidade ?? "",
            uf: client.uf ?? "",
            filialNome: client.filialId ? (branchNames.get(String(client.filialId)) ?? null) : null,
            vendedorId,
            vendedorNome: vendedorId ? (sellers.get(vendedorId) ?? null) : null,
            situacaoCompra: clientPurchaseStatus(rules, client.filialId, client.ultimaCompraEm, now),
            ultimaCompraEm: client.ultimaCompraEm ? new Date(client.ultimaCompraEm).toISOString() : null,
            importancia: importanceOf(client.importancia),
            lead: leads.get(String(client._id)) ?? null,
            classificador: classificador ? badgeOf(client.classificador, classificador.classes) : null,
            proximoPasso: nextSteps?.get(String(client._id)) ?? null,
            cobertura: badges.get(String(client._id))?.cobertura ?? null,
            voltaAoBolsaoEm: badges.get(String(client._id))?.voltaAoBolsaoEm ?? null,
            semVendaVoltaEm: badges.get(String(client._id))?.semVendaVoltaEm ?? null,
            visita: visits.ativo ? visitCycleBadge(client.ultimaVisitaEm, client.importancia?.nivel, visits.ciclo, now) : null,
            localizacao: client.localizacao ? { latitude: client.localizacao.latitude, longitude: client.localizacao.longitude } : null,
        }
    })
    const end = query.offset + rows.length
    return { items, total, nextOffset: end < total ? end : null, visao: query.visao, podeVerEquipe, faixaEmRisco, devolucaoAtiva: returnSettings.ativa, visitasAtivo: visits.ativo, pertoDoBolsao }
}
