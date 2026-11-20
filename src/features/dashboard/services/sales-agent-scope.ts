import { Types, type PipelineStage } from "mongoose"
import { Lead } from "@/lib/db/models/Lead"
import { AuthorizationError } from "@/lib/auth/errors"
import type { CompanyContext } from "@/lib/auth/context"
import { scopeToMongoFilter } from "@/lib/permissions/scope-query"
import type { AgentPortfolioRule } from "@/features/dashboard-settings/schemas"

/**
 * Escopo dos atendimentos do agente (`sales_agent.view`, grupo Dashboard: `filial` e `carteira`).
 * `filial` vale pela filial do atendimento. A `carteira` segue a configuração da empresa
 * (Configurações › Dashboards): `lead` = responsável do lead do atendimento (próprios e sem
 * responsável, como no funil); `destino` = quem recebeu a passagem (a própria pessoa, Bolsão ou
 * ainda não passado); `filial` = a carteira não se aplica.
 *
 * Devolve os estágios de agregação que vêm logo depois do `$match` dos filtros de tela.
 */
export async function agentSessionScopeStages(ctx: CompanyContext, carteira: AgentPortfolioRule): Promise<PipelineStage[]> {
    const scope = await ctx.scope("sales_agent.view")
    if (!scope.allowed) throw new AuthorizationError(403)
    const filial = scopeToMongoFilter(scope, { filial: "filialId" })
    const restricted = scope.dimensions.carteira && scope.dimensions.carteira.kind !== "global"
    if (!restricted || carteira === "filial") return [{ $match: filial }]
    if (carteira === "destino") return [{ $match: scopeToMongoFilter(scope, { filial: "filialId", carteira: "destino.userId" }) }]
    return [
        { $match: filial },
        { $lookup: { from: Lead.collection.name, localField: "leadId", foreignField: "_id", as: "_lead", pipeline: [{ $project: { responsavelId: 1 } }] } },
        { $unwind: { path: "$_lead", preserveNullAndEmptyArrays: true } },
        { $match: scopeToMongoFilter(scope, { carteira: "_lead.responsavelId" }) },
        { $project: { _lead: 0 } },
    ]
}

export const oid = (id: string) => new Types.ObjectId(id)
