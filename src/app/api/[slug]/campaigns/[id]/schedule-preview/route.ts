import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { schedulePreviewSchema } from "@/features/campaigns/schemas"
import { getChannelLimit } from "@/features/campaigns/services/channel-limit-service"
import { buildSchedulePlan } from "@/features/campaigns/utils/schedule-plan"
import { campaignNumberId, findCampaign } from "@/features/campaigns/services/campaign-service"
import type { CompanyContext } from "@/lib/auth/context"

/** Número gravado na campanha (rascunho novo, sem id válido ou sem número: `null`). */
async function campaignNumberOrNull(ctx: CompanyContext, id: string): Promise<string | null> {
    try {
        return campaignNumberId(await findCampaign(ctx, id))
    } catch {
        return null
    }
}

/**
 * POST /api/{slug}/campaigns/{id}/schedule-preview — plano de envio dia a dia com o limite
 * de 24 h do número de envio lido na Meta (`?numero=`, o escolhido na etapa WhatsApp; sem ele, o da campanha
 * gravada ou o único ativo). Sem o limite → 502 `CHANNEL_LIMIT_UNAVAILABLE`.
 */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, schedulePreviewSchema)
        if (!body.ok) return body.response
        const numero = req.nextUrl.searchParams.get("numero") ?? (await campaignNumberOrNull(ctx, params.id))
        const { limite } = await getChannelLimit(ctx, numero)
        return ok(buildSchedulePlan({ ...body.data, limiteDiario: limite }))
    },
    { permission: "campaigns.view" },
)
