import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Alert, type IAlert } from "@/lib/db/models/Alert"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import type { ScopeFieldMap } from "@/lib/permissions/scope-query"
import { memberNames } from "@/features/users/services/company-members"
import { ACTIVE_ALERT_TYPES, ALERT_BULK_LIMIT, ALERT_PAGE_SIZE, ALERT_PANEL_LIMIT, ALERT_MESSAGES, ALERT_TABS, ALERT_TAB_STATUSES, ALERT_TYPE_DEFS, NOT_IGNORABLE_MESSAGE, type AlertTab, type AlertView } from "../constants"
import type { AlertListQuery, BulkIgnoreAlertsData, IgnoreAlertData } from "../schemas"
import type { AlertDto, AlertListDto, AlertSummaryDto, BulkIgnoreResultDto } from "../types"
import { toAlertDto } from "../utils/alert-dto"
import { WHATSAPP_COST_ALERT_TYPE } from "@/features/whatsapp/costs/keys"
import { publishAlertsChanged } from "./alert-engine"

/**
 * Leitura e ações da central de alertas (#166). Escopo do grupo `alertas` (folha `alerts.view`):
 * `filial → filialId` e `carteira → responsavelId`.
 * - "Meus": os alertas em que a pessoa (`subjectId`, respeita o "visualizar como") é a responsável.
 * - "Equipe": com a carteira sem restrição, os alertas das filiais do escopo, inclusive os sem responsável.
 */

export const ALERT_SCOPE_FIELDS: ScopeFieldMap = { filial: "filialId", carteira: "responsavelId" }

type Filter = Record<string, unknown>

export const alertTeamForbidden = () => new DomainError(403, "Você não tem permissão para ver os alertas da equipe", "ALERTS_TEAM_FORBIDDEN")
const alertNotFound = () => new DomainError(404, "Alerta não encontrado", "NOT_FOUND")
const alertAlreadyClosed = () => new DomainError(409, ALERT_MESSAGES.alreadyClosed, "ALERT_ALREADY_CLOSED")
const viewAsReadOnly = () => new DomainError(403, "Ao visualizar como outra pessoa, não é possível resolver nem ignorar alertas.", "VIEW_AS_READ_ONLY")
const notIgnorable = () => new DomainError(409, NOT_IGNORABLE_MESSAGE, "ALERT_NOT_IGNORABLE")

/** Tipos que só fecham com "Marcar como resolvido" (`ignoravel: false`): fora do Ignorar e do lote. */
const NOT_IGNORABLE_TYPES = ACTIVE_ALERT_TYPES.filter((tipo) => ALERT_TYPE_DEFS[tipo].ignoravel === false)

/** Quem o alerta toca, para o tempo real: o responsável. */
const alertUsers = (alert: Pick<IAlert, "responsavelId">) => (alert.responsavelId ? [String(alert.responsavelId)] : [])

/** Vê a Equipe: `alerts.view` com a carteira sem restrição no grupo. */
export async function canSeeTeamAlerts(ctx: CompanyContext): Promise<boolean> {
    if (!ctx.can("alerts.view")) return false
    const scope = await ctx.scope("alerts.view")
    if (!scope.allowed) return false
    const carteira = scope.dimensions.carteira
    return !carteira || carteira.kind === "global"
}

/** Só os tipos ativos: documento de tipo desconhecido (removido, ou gravado por outro sistema) nunca chega à tela. */
const KNOWN_TYPES: Filter = { tipo: { $in: ACTIVE_ALERT_TYPES.filter(t=>!t.startsWith("marketing_")) } }
/** Tipos com filial e responsável (o custo do WhatsApp, ZC-45, é da empresa e tem regra própria de visibilidade). */
const SCOPED_TYPES: Filter = { tipo: { $in: ACTIVE_ALERT_TYPES.filter((tipo) => tipo !== WHATSAPP_COST_ALERT_TYPE&&!tipo.startsWith("marketing_")) } }

export async function alertVisibilityFilter(ctx: CompanyContext, visao: AlertView): Promise<Filter> {
    if (visao === "meus") {
        const me = new Types.ObjectId(ctx.auth.subjectId)
        return { companyId: new Types.ObjectId(ctx.companyId), responsavelId: me, ...KNOWN_TYPES }
    }
    if (!(await canSeeTeamAlerts(ctx))) throw alertTeamForbidden()
    const scoped: Filter = { $and: [await ctx.scopedFilter("alerts.view", ALERT_SCOPE_FIELDS), SCOPED_TYPES] }
    // Custo do WhatsApp (R6): na Equipe, para quem vê os custos, mesmo com restrição de filial (o alerta não tem filial).
    const extra:string[]=ctx.can('settings.whatsapp.costs.view')?[WHATSAPP_COST_ALERT_TYPE]:[]
    if(ctx.can('marketing.view')&&ctx.can('funnel.view')){
      const scopes=await Promise.all([ctx.scope('marketing.view'),ctx.scope('funnel.view'),ctx.scope('alerts.view')])
      if(scopes.every(s=>s.allowed&&(!s.dimensions.filial||s.dimensions.filial.kind==='global')&&(!s.dimensions.carteira||s.dimensions.carteira.kind==='global'))){extra.push('marketing_falhas','marketing_queda');if(ctx.can('marketing.configure')||ctx.can('marketing.manage_sends'))extra.push('marketing_credencial')}
    }
    return extra.length?{$or:[scoped,{companyId:new Types.ObjectId(ctx.companyId),tipo:extra.length===1?extra[0]:{$in:extra}}]}:scoped
}

/** Alertas que a pessoa pode ver e tratar: os próprios e, com a equipe, os do escopo. */
async function alertItemFilter(ctx: CompanyContext): Promise<Filter> {
    const own = await alertVisibilityFilter(ctx, "meus")
    if (!(await canSeeTeamAlerts(ctx))) return own
    return { $or: [own, await alertVisibilityFilter(ctx, "equipe")] }
}

const LIST_FIELDS = { companyId: 0, chave: 0 } as const

function listFilter(base: Filter, query: Pick<AlertListQuery, "tipo" | "responsavel">, tab?: AlertTab): Filter {
    const parts: Filter[] = [base]
    if (tab) parts.push({ status: { $in: ALERT_TAB_STATUSES[tab] } })
    if (query.tipo) parts.push({ tipo: query.tipo })
    if (query.responsavel) parts.push({ responsavelId: query.responsavel === "sem" ? null : new Types.ObjectId(query.responsavel) })
    return parts.length === 1 ? base : { $and: parts }
}

async function toDtos(ctx: CompanyContext, rows: IAlert[]): Promise<AlertDto[]> {
    const names = await memberNames(ctx.companyId)
    return rows.map((row) => toAlertDto(row, ctx.company.slug, names, ctx.auth.subjectId))
}

/** Tela Alertas: aba, visão, tipo e responsável (só na Equipe), em páginas de 50. */
export async function listAlerts(ctx: CompanyContext, query: AlertListQuery): Promise<AlertListDto> {
    await dbConnect()
    const podeVerEquipe = await canSeeTeamAlerts(ctx)
    const base = await alertVisibilityFilter(ctx, query.visao)
    const filters = { tipo: query.tipo, responsavel: query.visao === "equipe" ? query.responsavel : undefined }
    const sortField = query.aba === "abertos" ? "abertoEm" : "fechadoEm"
    const [rows, counts, responsaveis] = await Promise.all([
        Alert.find(listFilter(base, filters, query.aba)).select(LIST_FIELDS).sort({ [sortField]: -1, _id: -1 }).skip(query.pagina * ALERT_PAGE_SIZE).limit(ALERT_PAGE_SIZE + 1).lean() as Promise<IAlert[]>,
        Promise.all(ALERT_TABS.map((tab) => Alert.countDocuments(listFilter(base, filters, tab)))),
        query.visao === "equipe" ? (Alert.distinct("responsavelId", listFilter(base, { tipo: query.tipo }, "abertos")) as Promise<Array<Types.ObjectId | null>>) : Promise.resolve([]),
    ])
    const names = await memberNames(ctx.companyId)
    return {
        itens: rows.slice(0, ALERT_PAGE_SIZE).map((row) => toAlertDto(row, ctx.company.slug, names, ctx.auth.subjectId)),
        temMais: rows.length > ALERT_PAGE_SIZE,
        contagem: Object.fromEntries(ALERT_TABS.map((tab, index) => [tab, counts[index] ?? 0])) as Record<AlertTab, number>,
        podeVerEquipe,
        responsaveis: responsaveis
            .filter((id): id is Types.ObjectId => !!id)
            .map((id) => ({ id: String(id), nome: names.get(String(id)) ?? "Usuário removido" }))
            .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    }
}

const PANEL_SORT = { faixaOrdem: 1, problemaDesde: 1, _id: 1 } as const

/** Sino e menu: contagens e até 8 abertos por aba, por urgência e depois o problema mais antigo. */
export async function alertSummary(ctx: CompanyContext): Promise<AlertSummaryDto> {
    await dbConnect()
    const podeVerEquipe = await canSeeTeamAlerts(ctx)
    const open: Filter = { status: "aberto" }
    const mine: Filter = { ...(await alertVisibilityFilter(ctx, "meus")), ...open }
    const team: Filter | null = podeVerEquipe ? { $and: [await alertVisibilityFilter(ctx, "equipe"), open] } : null
    const [meus, itensMeus, equipe, itensEquipe] = await Promise.all([
        Alert.countDocuments(mine),
        Alert.find(mine).select(LIST_FIELDS).sort(PANEL_SORT).limit(ALERT_PANEL_LIMIT).lean() as Promise<IAlert[]>,
        team ? Alert.countDocuments(team) : Promise.resolve(null),
        team ? (Alert.find(team).select(LIST_FIELDS).sort(PANEL_SORT).limit(ALERT_PANEL_LIMIT).lean() as Promise<IAlert[]>) : Promise.resolve([] as IAlert[]),
    ])
    return { meus, equipe, podeVerEquipe, itensMeus: await toDtos(ctx, itensMeus), itensEquipe: await toDtos(ctx, itensEquipe) }
}

async function findVisible(ctx: CompanyContext, id: string): Promise<IAlert> {
    if (!Types.ObjectId.isValid(id)) throw alertNotFound()
    const alert = (await Alert.findOne({ $and: [{ _id: new Types.ObjectId(id) }, await alertItemFilter(ctx)] }).lean()) as IAlert | null
    if (!alert) throw alertNotFound()
    return alert
}

export async function getAlert(ctx: CompanyContext, id: string): Promise<AlertDto> {
    await dbConnect()
    const [dto] = await toDtos(ctx, [await findVisible(ctx, id)])
    return dto!
}

/** Fecha um alerta aberto à mão (resolver ou ignorar), com histórico, auditoria e tempo real. */
async function closeAlert(ctx: CompanyContext, id: string, status: "resolvido" | "ignorado", data: IgnoreAlertData | null): Promise<AlertDto> {
    await dbConnect()
    if (ctx.auth.viewAs) throw viewAsReadOnly()
    const alert = await findVisible(ctx, id)
    if (alert.status !== "aberto") throw alertAlreadyClosed()
    if (status === "ignorado" && ALERT_TYPE_DEFS[alert.tipo].ignoravel === false) throw notIgnorable()
    const now = new Date()
    const porId = new Types.ObjectId(ctx.auth.userId)
    const porNome = ctx.auth.user.nome || "Usuário"
    const fechamento = { porId, porNome, em: now, motivo: data?.motivo ?? null, detalhe: data?.detalhe || null }
    const updated = (await Alert.findOneAndUpdate(
        { _id: alert._id, companyId: alert.companyId, status: "aberto" },
        { $set: { status, fechadoEm: now, fechamento, updatedAt: now }, $push: { historico: { tipo: status, em: now, porId, porNome, motivo: fechamento.motivo, detalhe: fechamento.detalhe } } },
        { returnDocument: "after" },
    ).lean()) as IAlert | null
    // Outra pessoa (ou a rotina) fechou entre a leitura e a gravação.
    if (!updated) throw alertAlreadyClosed()
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Alerta",
        entidadeId: String(alert._id),
        acao: "ATUALIZAR",
        antes: { status: "aberto" },
        depois: { status, motivo: fechamento.motivo, detalhe: fechamento.detalhe },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ alertId: String(alert._id), tipo: alert.tipo, status }, "[alerts] Alerta fechado à mão")
    await publishAlertsChanged(ctx.companyId, alert.filialId ? [String(alert.filialId)] : [], alertUsers(alert))
    const [dto] = await toDtos(ctx, [updated])
    return dto!
}

export const resolveAlert = (ctx: CompanyContext, id: string) => closeAlert(ctx, id, "resolvido", null)
export const ignoreAlert = (ctx: CompanyContext, id: string, data: IgnoreAlertData) => closeAlert(ctx, id, "ignorado", data)

/**
 * "Ignorar os N filtrados" (#287): refaz a busca da tela (visão, Tipo e Responsável na Equipe, só os abertos,
 * dentro do escopo da pessoa) e ignora até `ALERT_BULK_LIMIT` de uma vez, com o motivo. Alerta que fechou
 * no meio do caminho não entra (update condicionado a "aberto"). Uma auditoria e um evento por lote.
 */
export async function bulkIgnoreAlerts(ctx: CompanyContext, input: BulkIgnoreAlertsData): Promise<BulkIgnoreResultDto> {
    await dbConnect()
    if (ctx.auth.viewAs) throw viewAsReadOnly()
    const responsavel = input.visao === "equipe" ? input.responsavel : undefined
    // Selecionados: só os abertos que a pessoa vê (id de outra empresa ou fora do escopo é descartado).
    if (input.tipo && NOT_IGNORABLE_TYPES.includes(input.tipo)) throw notIgnorable()
    const selected = input.ids
        ? { $and: [{ _id: { $in: input.ids.map((id) => new Types.ObjectId(id)) } }, await alertItemFilter(ctx), { status: "aberto" }] }
        : listFilter(await alertVisibilityFilter(ctx, input.visao), { tipo: input.tipo, responsavel }, "abertos")
    // Os que só fecham com "Marcar como resolvido" ficam fora do lote (marcados na lista são descartados).
    const filter = { $and: [selected, { tipo: { $nin: NOT_IGNORABLE_TYPES } }] }
    const rows = (await Alert.find(filter)
        .select({ _id: 1, filialId: 1, responsavelId: 1 })
        .sort({ abertoEm: -1, _id: -1 })
        .limit(ALERT_BULK_LIMIT + 1)
        .lean()) as Array<Pick<IAlert, "_id" | "filialId" | "responsavelId">>
    const batch = rows.slice(0, ALERT_BULK_LIMIT)
    if (!batch.length) return { ignorados: 0, restantes: false }

    const now = new Date()
    const porId = new Types.ObjectId(ctx.auth.userId)
    const porNome = ctx.auth.user.nome || "Usuário"
    const detalhe = input.detalhe || null
    const result = await Alert.updateMany(
        { _id: { $in: batch.map((row) => row._id) }, companyId: new Types.ObjectId(ctx.companyId), status: "aberto" },
        {
            $set: { status: "ignorado", fechadoEm: now, fechamento: { porId, porNome, em: now, motivo: input.motivo, detalhe, emLote: true }, updatedAt: now },
            $push: { historico: { tipo: "ignorado", em: now, porId, porNome, motivo: input.motivo, detalhe, emLote: true } },
        },
    )
    const ignorados = result.modifiedCount
    const filtros = input.ids ? { selecionados: input.ids.length } : { visao: input.visao, tipo: input.tipo, responsavel: responsavel ?? null }
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Alerta",
        entidadeId: "lote",
        acao: "ATUALIZAR",
        antes: { status: "aberto" },
        depois: { status: "ignorado", emLote: true, quantidade: ignorados, filtros, motivo: input.motivo, detalhe },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ ...filtros, ignorados }, "[alerts] Alertas ignorados em lote")
    if (ignorados) {
        const filiais = new Set(batch.flatMap((row) => (row.filialId ? [String(row.filialId)] : [])))
        const usuarios = new Set(batch.flatMap(alertUsers))
        await publishAlertsChanged(ctx.companyId, filiais, usuarios)
    }
    return { ignorados, restantes: rows.length > ALERT_BULK_LIMIT }
}
