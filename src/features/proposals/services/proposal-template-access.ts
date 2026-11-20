import type { CompanyContext } from "@/lib/auth/context"
import { IMPOSSIBLE_FILTER } from "@/lib/permissions/scope-query"

/**
 * Escopo dos modelos de proposta (`settings.sales.*`, escopo `filial`):
 *
 * - LEITURA: escopo global vê todos; restrito vê os de "Todas as filiais" e os das suas filiais;
 * - EDIÇÃO (`settings.sales.edit`): modelo de uma filial exige a filial no escopo; modelo de
 *   "Todas as filiais" (`filialId: null`) exige escopo global (administração da empresa).
 */

export interface TemplateScope {
    allowed: boolean
    global: boolean
    filiais: ReadonlySet<string>
}

export async function templateScope(ctx: CompanyContext): Promise<TemplateScope> {
    const scope = await ctx.scope("settings.sales.view")
    if (!scope.allowed) return { allowed: false, global: false, filiais: new Set() }
    const dim = scope.dimensions.filial
    if (!dim || dim.kind === "global") return { allowed: true, global: true, filiais: new Set() }
    return { allowed: true, global: false, filiais: new Set(dim.values.filter((value): value is string => typeof value === "string")) }
}

/** Filtro Mongo da leitura (sempre com `companyId`). */
export function templateReadFilter(ctx: CompanyContext, scope: TemplateScope): Record<string, unknown> {
    if (!scope.allowed) return { companyId: ctx.companyId, ...IMPOSSIBLE_FILTER }
    if (scope.global) return { companyId: ctx.companyId }
    return { companyId: ctx.companyId, $or: [{ filialId: null }, { filialId: { $in: [...scope.filiais] } }] }
}

/** Pode criar/editar/excluir um modelo desta filial (`null` = todas as filiais)? */
export function canEditTemplate(ctx: CompanyContext, scope: TemplateScope, filialId: string | null): boolean {
    if (!ctx.can("settings.sales.edit") || !scope.allowed) return false
    if (scope.global) return true
    return filialId !== null && scope.filiais.has(filialId)
}
