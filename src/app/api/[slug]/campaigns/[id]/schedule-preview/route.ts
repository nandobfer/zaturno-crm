import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { schedulePreviewSchema } from "@/features/campaigns/schemas"
import { getChannelLimit } from "@/features/campaigns/services/channel-limit-service"
import { buildSchedulePlan } from "@/features/campaigns/utils/schedule-plan"

/**
 * POST /api/{slug}/campaigns/{id}/schedule-preview — plano de envio dia a dia (FR-056) com o limite
 * de 24 h do número de envio lido na Meta. Sem o limite → 502 `CHANNEL_LIMIT_UNAVAILABLE`.
 */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx }) => {
        const body = await parseBody(req, schedulePreviewSchema)
        if (!body.ok) return body.response
        const { limite } = await getChannelLimit(ctx)
        return ok(buildSchedulePlan({ ...body.data, limiteDiario: limite }))
    },
    { permission: "campaigns.view" },
)
