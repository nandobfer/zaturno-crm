import { Types, type PipelineStage } from "mongoose"
import { Appointment } from "@/lib/db/models/Appointment"
import { Lead } from "@/lib/db/models/Lead"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import type { IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import type { CompanyContext } from "@/lib/auth/context"
import { agendaItemFilter } from "@/features/agenda/services/agenda-access"
import { LEAD_SCOPE_FIELDS } from "@/features/funnel/services/lead-access"
import { assertMarketing } from "../../services/access"
import { CONVERSION_PATHS, getRetentionPolicy } from "../../services/policy-service"
import { activeConditions } from "../../utils/expiration"

/** Quais envios uma pessoa alcança (ZC-98): a tela e a rotina que age a pedido dela usam a mesma regra. */

export type DeliveryRow = IMarketingConversionDelivery & { conversao: IMarketingConversion; lead: { _id: Types.ObjectId; codigo: string } }

/** Envios cujo lead está no alcance de `marketing.view` ou da gestão de envios, e cujo compromisso a pessoa vê. */
export async function visiblePipeline(ctx: CompanyContext, first: Record<string, unknown>, manage: boolean, channel: "google" | "formularios" = "google"): Promise<PipelineStage[]> {
    const companyId = new Types.ObjectId(ctx.companyId)
    const policy = await getRetentionPolicy()
    const own = channel === "formularios" ? { companyId, "formularioMeta.ordem": { $type: "number" } } : { companyId, "google.acaoId": { $type: "string" } }
    // O alcance do funil vale sempre; comandar envios soma o alcance dessa permissão.
    const scopes = [await ctx.scopedFilter("funnel.view", LEAD_SCOPE_FIELDS), await ctx.scopedFilter(manage || !ctx.can("marketing.view") ? "marketing.manage_sends" : "marketing.view", LEAD_SCOPE_FIELDS)]
    const linked = ctx.can("agenda.own") ? await MarketingConversion.distinct("appointmentId", { companyId, appointmentId: { $ne: null } }) : []
    const allowed = linked.length > 0 ? await Appointment.distinct("_id", { $and: [await agendaItemFilter(ctx), { companyId, _id: { $in: linked } }] }) : []
    return [
        { $match: { ...own, ...first } },
        { $sort: { criadaEm: -1, _id: -1 } },
        {
            $lookup: {
                from: MarketingConversion.collection.name,
                localField: "conversionId",
                foreignField: "_id",
                as: "conversao",
                pipeline: [{ $match: { companyId, $and: [...activeConditions(policy, "retencaoJornada", CONVERSION_PATHS, new Date()), { $or: [{ appointmentId: null }, { appointmentId: { $in: allowed } }] }] } }],
            },
        },
        { $unwind: "$conversao" },
        { $lookup: { from: Lead.collection.name, localField: "conversao.leadId", foreignField: "_id", as: "lead", pipeline: [{ $match: { $and: scopes } }, { $project: { codigo: 1 } }] } },
        { $unwind: "$lead" },
    ]
}

export function assertCanSee(ctx: CompanyContext): void {
    assertMarketing(ctx, "marketing.view", "marketing.manage_sends")
    assertMarketing(ctx, "funnel.view")
}
