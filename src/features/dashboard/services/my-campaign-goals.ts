import { dbConnect } from "@/lib/db"
import { Campaign, type ICampaign } from "@/lib/db/models/Campaign"
import type { CompanyContext } from "@/lib/auth/context"
import { brasiliaDayEnd } from "@/features/offers/constants"
import { loadCampaignClientRows } from "@/features/campaigns/services/campaign-client-rows"
import { campaignGoalTiming, FROZEN_STATUSES } from "@/features/campaigns/services/campaign-goal-timing"
import { goalActuals, goalAuthors, goalProgress } from "@/features/campaigns/utils/goal-progress"
import { brasiliaClock } from "@/features/campaigns/utils/goal-status"
import { loadDashboardSettings } from "@/features/dashboard-settings/services/dashboard-settings-service"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { MyCampaignGoalsDto } from "../types"
import { rowValue } from "../utils/goal-breakdown"

/**
 * "Metas das campanhas" em Meus resultados: campanhas EM ANDAMENTO (período vigente, aprovadas e
 * não abortadas) com clientes da carteira do vendedor no público — mesma atribuição do relatório
 * (lead da campanha; sem lead, o vendedor do envio). Traz a meta e o realizado da campanha inteira
 * e só a contribuição do próprio vendedor (`subjectId`), nunca números de outros vendedores.
 */

const LIMIT = 30

export async function myCampaignGoals(ctx: CompanyContext, now = new Date()): Promise<MyCampaignGoalsDto> {
    await dbConnect()
    const today = brasiliaClock(now).day
    const campaigns = (await Campaign.find({
        companyId: ctx.companyId,
        status: { $in: FROZEN_STATUSES.filter((status) => status !== "abortada") },
        "metas.0": { $exists: true },
        "periodo.inicio": { $ne: null, $lte: today },
        "periodo.fim": { $ne: null, $gte: today },
    })
        .select("_id codigo nome status periodo metas agenda publicoEstimado disparo.planoEnvio")
        .sort({ "periodo.inicio": -1 })
        .limit(LIMIT)
        .lean()) as ICampaign[]
    if (!campaigns.length) return { campanhas: [] }

    const settings = { ...(await loadDashboardSettings(ctx.companyId)), indicadoresVolume: [] }
    const me = ctx.auth.subjectId
    const result: MyCampaignGoalsDto["campanhas"] = []
    for (const campaign of campaigns) {
        const { rows } = await loadCampaignClientRows(ctx.companyId, campaign._id, settings, now)
        const mine = rows.filter((row) => row.vendedorId === me)
        if (!mine.length) continue
        const metas = campaign.metas ?? []
        const periodoFim = campaign.periodo?.fim ? brasiliaDayEnd(campaign.periodo.fim) : null
        const [timing, names] = await Promise.all([campaignGoalTiming(ctx, campaign, now), userDisplayNames(goalAuthors(metas))])
        result.push({
            id: String(campaign._id),
            codigo: campaign.codigo,
            nome: campaign.nome,
            periodo: { inicio: campaign.periodo?.inicio ?? null, fim: campaign.periodo?.fim ?? null },
            metas: goalProgress(metas, goalActuals(rows, periodoFim), timing, names),
            voce: {
                valor: Math.round(mine.reduce((sum, row) => sum + rowValue(row, "financeira", periodoFim), 0) * 100) / 100,
                convertidos: mine.reduce((sum, row) => sum + rowValue(row, "conversao", periodoFim), 0),
            },
        })
    }
    return { campanhas: result }
}
