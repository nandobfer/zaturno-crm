import { Types } from "mongoose"
import { isWithinScope } from "@nandobfer/perfix"
import { Lead } from "@/lib/db/models/Lead"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import type { ScopeFieldMap } from "@/lib/permissions/scope-query"
import type { IClient } from "@/lib/db/models/Client"
import { listCompanyMembers } from "@/features/users/services/company-members"
import type { AgendaView } from "../constants"

/**
 * Quem vê e quem age nas Tarefas e na Agenda (issue #89). Escopo do grupo `agenda` (folha de
 * visualização `agenda.own`): `filial → filialId` (filial do cliente) e `carteira → responsavelId`.
 * - "Minha": os itens em que a pessoa (`subjectId`, que respeita o "visualizar como") é a responsável.
 * - "Da equipe": com `agenda.team` e a carteira sem restrição, os itens das filiais do escopo
 *   (gerente: as dele; Diretoria: a empresa toda). Vendedor (carteira restrita) nunca vê a equipe.
 */

export const AGENDA_SCOPE_FIELDS: ScopeFieldMap = { filial: "filialId", carteira: "responsavelId" }

type Filter = Record<string, unknown>

export const agendaTeamForbidden = () => new DomainError(403, "Você não tem permissão para ver as tarefas e a agenda da equipe", "AGENDA_TEAM_FORBIDDEN")

/** Pode ver a equipe e repassar: `agenda.team` sem a carteira restrita no grupo. */
export async function canSeeTeamAgenda(ctx: CompanyContext): Promise<boolean> {
    if (!ctx.can("agenda.team")) return false
    const scope = await ctx.scope("agenda.own")
    if (!scope.allowed) return false
    const carteira = scope.dimensions.carteira
    return !carteira || carteira.kind === "global"
}

/** Filtro de visibilidade da visão pedida (Da equipe sem permissão → 403). `vendedores` só restringe a equipe. */
export async function agendaVisibilityFilter(ctx: CompanyContext, visao: AgendaView, vendedores: readonly string[] = []): Promise<Filter> {
    if (visao === "minha") return { companyId: ctx.companyId, responsavelId: new Types.ObjectId(ctx.auth.subjectId) }
    if (!(await canSeeTeamAgenda(ctx))) throw agendaTeamForbidden()
    const scoped = await ctx.scopedFilter("agenda.own", AGENDA_SCOPE_FIELDS)
    if (!vendedores.length) return scoped
    return { $and: [scoped, { responsavelId: { $in: vendedores.map((id) => new Types.ObjectId(id)) } }] }
}

/** Itens que a pessoa pode ver e alterar: os próprios e, com a equipe, os do escopo. */
export async function agendaItemFilter(ctx: CompanyContext): Promise<Filter> {
    const own = await agendaVisibilityFilter(ctx, "minha")
    if (!(await canSeeTeamAgenda(ctx))) return own
    return { $or: [own, await agendaVisibilityFilter(ctx, "equipe")] }
}

/** Visão efetiva para resumos (Minha carteira, ficha): a equipe só para quem pode. */
export async function effectiveAgendaView(ctx: CompanyContext, visao: AgendaView): Promise<AgendaView> {
    return visao === "equipe" && (await canSeeTeamAgenda(ctx)) ? "equipe" : "minha"
}

/** Nome de quem está logado (autor do histórico). */
export const actorName = (ctx: CompanyContext): string => ctx.auth.user.nome || "Usuário"

export interface ResolvedResponsible {
    id: string
    nome: string
}

/**
 * Responsável de um item novo ou repassado:
 * - vazio ou a própria pessoa → quem está logado;
 * - outra pessoa → só com a equipe (`agenda.team`), membro ativo da empresa, que atende a filial do
 *   cliente, e o item tem de ficar no escopo de quem grava (gerente: as filiais dele).
 */
export async function resolveResponsible(ctx: CompanyContext, requested: string | null | undefined, client: Pick<IClient, "filialId">): Promise<ResolvedResponsible> {
    const self = { id: ctx.auth.userId, nome: actorName(ctx) }
    if (!requested || requested === ctx.auth.userId) return self
    if (!(await canSeeTeamAgenda(ctx))) throw new DomainError(403, "Você só pode criar tarefas e compromissos para você", "AGENDA_SELF_ONLY")
    const member = (await listCompanyMembers(ctx.companyId)).find((item) => item.id === requested)
    if (!member) throw fieldDomainError(400, "O responsável informado não tem acesso a esta empresa", "INVALID_RESPONSIBLE", "responsavelId")
    const filialId = client.filialId ? String(client.filialId) : null
    if (filialId && member.filiais.length > 0 && !member.filiais.includes(filialId)) {
        throw fieldDomainError(400, "O responsável não atende a filial do cliente", "RESPONSIBLE_OUT_OF_BRANCH", "responsavelId")
    }
    const scope = await ctx.scope("agenda.own")
    if (!isWithinScope(scope, { filial: filialId, carteira: member.id })) {
        throw new DomainError(403, "Você só pode repassar para vendedores das suas filiais", "OUT_OF_SCOPE")
    }
    return { id: member.id, nome: member.nome }
}

/** Lead opcional: do mesmo cliente e da empresa; senão erro no campo. */
export async function assertLeadOfClient(ctx: CompanyContext, leadId: string | null | undefined, clientId: string): Promise<Types.ObjectId | null> {
    if (!leadId) return null
    const exists = await Lead.exists({ _id: leadId, companyId: ctx.companyId, clientId: new Types.ObjectId(clientId) })
    if (!exists) throw fieldDomainError(400, "O lead informado não é deste cliente", "INVALID_LEAD", "leadId")
    return new Types.ObjectId(leadId)
}

/** Nome do responsável para exibição (membros da empresa). */
export async function responsibleNames(companyId: string): Promise<Map<string, string>> {
    return new Map((await listCompanyMembers(companyId)).map((member) => [member.id, member.nome]))
}
