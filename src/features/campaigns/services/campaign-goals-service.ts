import { Types } from "mongoose"
import { Campaign } from "@/lib/db/models/Campaign"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { brasiliaDayEnd } from "@/features/offers/constants"
import { loadDashboardSettings } from "@/features/dashboard-settings/services/dashboard-settings-service"
import type { CampaignGoalProgressDto } from "../types"
import { goalActuals, goalAuthors, goalProgress } from "../utils/goal-progress"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { loadCampaignClientRows } from "./campaign-client-rows"
import { campaignGoalTiming, FROZEN_STATUSES } from "./campaign-goal-timing"
import { findCampaign } from "./campaign-service"

/**
 * Metas × realizado da campanha, com ritmo esperado e status. Antes da aprovação não há público
 * congelado: o realizado das calculadas fica vazio.
 */
export async function campaignGoals(ctx: CompanyContext, id: string, now = new Date()): Promise<CampaignGoalProgressDto[]> {
    const campaign = await findCampaign(ctx, id)
    const metas = campaign.metas ?? []
    if (!metas.length) return []
    const [timing, names] = await Promise.all([campaignGoalTiming(ctx, campaign, now), userDisplayNames(goalAuthors(metas))])
    const needsRows = metas.some((meta) => meta.metrica) && FROZEN_STATUSES.includes(campaign.status)
    if (!needsRows) return goalProgress(metas, null, timing, names)
    const { rows } = await loadCampaignClientRows(ctx.companyId, campaign._id, await loadDashboardSettings(ctx.companyId), now)
    return goalProgress(metas, goalActuals(rows, campaign.periodo?.fim ? brasiliaDayEnd(campaign.periodo.fim) : null), timing, names)
}

/** Realizado de uma meta personalizada (sem métrica calculada), informado à mão a partir da aprovação. */
export async function setGoalProgress(ctx: CompanyContext, id: string, goalTypeId: string, realizado: number | null): Promise<CampaignGoalProgressDto[]> {
    const campaign = await findCampaign(ctx, id)
    if (!FROZEN_STATUSES.includes(campaign.status)) throw new DomainError(409, "O realizado é informado depois que a campanha é aprovada.", "GOAL_NOT_STARTED")
    const meta = (campaign.metas ?? []).find((item) => String(item.goalTypeId) === goalTypeId)
    if (!meta) throw new DomainError(404, "Meta não encontrada nesta campanha")
    if (meta.metrica) throw new DomainError(409, "O realizado desta meta é calculado pelo CRM.", "GOAL_CALCULATED")
    const result = await Campaign.updateOne(
        { _id: campaign._id, companyId: ctx.companyId, "metas.goalTypeId": meta.goalTypeId },
        { $set: { "metas.$.realizado": realizado, "metas.$.realizadoEm": new Date(), "metas.$.realizadoPor": new Types.ObjectId(ctx.auth.userId) }, _auditContext: createAuditContext(ctx.auth.authId) },
    )
    if (!result.matchedCount) throw new DomainError(404, "Meta não encontrada nesta campanha")
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Campanha",
        entidadeId: id,
        acao: "ATUALIZAR",
        antes: { meta: meta.nome, realizado: meta.realizado ?? null },
        depois: { meta: meta.nome, realizado },
    })
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: "campaign-updated", payload: { campaignId: id, status: campaign.status } })
    return campaignGoals(ctx, id)
}
