import { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import type { ScopeFieldMap } from "@/lib/permissions/scope-query"
import type { VisitView } from "../constants"

/**
 * Quem vê as visitas (issue #51). Escopo do grupo `visitas` (folha de visualização `visits.view`):
 * `filial → filialId` (filial do cliente) e `carteira → vendedorId`.
 * - "Minha": as visitas da pessoa (`subjectId`, que respeita o "visualizar como").
 * - "Da equipe": com `visits.team` e a carteira sem restrição, as visitas das filiais do escopo (gerente: as
 *   dele; Diretoria: a empresa toda). Vendedor (carteira restrita) nunca vê a equipe.
 */

export const VISIT_SCOPE_FIELDS: ScopeFieldMap = { filial: "filialId", carteira: "vendedorId" }

type Filter = Record<string, unknown>

export const visitsTeamForbidden = () => new DomainError(403, "Você não tem permissão para ver as visitas da equipe", "VISITS_TEAM_FORBIDDEN")

export async function canSeeTeamVisits(ctx: CompanyContext): Promise<boolean> {
    if (!ctx.can("visits.team")) return false
    const scope = await ctx.scope("visits.view")
    if (!scope.allowed) return false
    const carteira = scope.dimensions.carteira
    return !carteira || carteira.kind === "global"
}

/** Filtro da visão pedida (Da equipe sem permissão → 403). `vendedores` só restringe a equipe. */
export async function visitVisibilityFilter(ctx: CompanyContext, visao: VisitView, vendedores: readonly string[] = []): Promise<Filter> {
    if (visao === "minha") return { companyId: new Types.ObjectId(ctx.companyId), vendedorId: new Types.ObjectId(ctx.auth.subjectId) }
    if (!(await canSeeTeamVisits(ctx))) throw visitsTeamForbidden()
    const scoped = await ctx.scopedFilter("visits.view", VISIT_SCOPE_FIELDS)
    if (!vendedores.length) return scoped
    return { $and: [scoped, { vendedorId: { $in: vendedores.map((id) => new Types.ObjectId(id)) } }] }
}

/** Visitas que a pessoa pode ver: as próprias e, com a equipe, as do escopo. */
export async function visitItemFilter(ctx: CompanyContext): Promise<Filter> {
    const own = await visitVisibilityFilter(ctx, "minha")
    if (!(await canSeeTeamVisits(ctx))) return own
    return { $or: [own, await visitVisibilityFilter(ctx, "equipe")] }
}
