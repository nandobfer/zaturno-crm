import { restrictedScopes } from "@nandobfer/perfix"
import type { ILead } from "@/lib/db/models/Lead"
import type { CompanyContext } from "@/lib/auth/context"
import { scopes } from "@/lib/permissions/scopes"
import { companyMarketingReceiptsChannel } from "@/lib/pusher/channel-names"

/**
 * Quem alcança os recebimentos (ZC-96): a mesma regra da consulta decide quais canais a pessoa assina e em quais cada
 * mudança é publicada.
 */

/** Alcança a empresa inteira? O limite de carteira vale mesmo para permissões que não filtram por ela, como a de configurar. */
export async function seesEverything(ctx: CompanyContext): Promise<boolean> {
    // Simulando outra pessoa, o limite de quem simula também vale.
    const restricted: readonly string[] = [ctx.auth.roles, ctx.auth.real?.roles].flatMap((roles) => (roles ? restrictedScopes(scopes, roles) : []))
    if (restricted.includes("filial") || restricted.includes("carteira")) return false
    const scope = await ctx.scope(ctx.can("marketing.view") ? "marketing.view" : "marketing.configure")
    return scope.allowed && (!scope.dimensions.filial || scope.dimensions.filial.kind === "global") && (!scope.dimensions.carteira || scope.dimensions.carteira.kind === "global")
}

/** Canais de recebimentos da pessoa: o da empresa inteira ou um por filial e responsável das oportunidades que ela alcança. */
export async function receiptChannels(ctx: CompanyContext): Promise<string[]> {
    if (!ctx.can("marketing.view") && !ctx.can("marketing.configure")) return []
    if (await seesEverything(ctx)) return [companyMarketingReceiptsChannel(ctx.companyId)]
    if (!ctx.can("marketing.view") || !ctx.can("funnel.view")) return []
    const scope = await ctx.scope("funnel.view")
    if (!scope.allowed) return []
    const { dimensions } = scope
    const filiais = !dimensions.filial || dimensions.filial.kind === "global" ? ["all"] : dimensions.filial.values.filter((value) => value !== null).map(String)
    const responsaveis = !dimensions.carteira || dimensions.carteira.kind === "global" ? ["all"] : dimensions.carteira.values.map((value) => (value === null ? "none" : String(value)))
    return filiais.flatMap((filial) => responsaveis.map((responsavel) => companyMarketingReceiptsChannel(ctx.companyId, { filial, responsavel })))
}

/** Onde publicar a mudança de um recebimento, com a oportunidade a que ele está vinculado. */
export function receiptAudience(companyId: string, lead: Pick<ILead, "filialId" | "responsavelId"> | null): string[] {
    const base = companyMarketingReceiptsChannel(companyId)
    if (!lead) return [base]
    const filiais = ["all", ...(lead.filialId ? [String(lead.filialId)] : [])]
    const responsaveis = ["all", lead.responsavelId ? String(lead.responsavelId) : "none"]
    return [base, ...filiais.flatMap((filial) => responsaveis.map((responsavel) => companyMarketingReceiptsChannel(companyId, { filial, responsavel })))]
}
