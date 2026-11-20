import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { goalProgressSchema } from "@/features/campaigns/schemas"
import { setGoalProgress } from "@/features/campaigns/services/campaign-goals-service"

export const runtime = "nodejs"

/** PATCH /api/{slug}/campaigns/{id}/goals/{goalTypeId} — realizado de uma meta personalizada (`{ realizado }`). */
export const PATCH = withCompanyRoute<{ id: string; goalTypeId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, goalProgressSchema)
        if (!body.ok) return body.response
        return ok(await setGoalProgress(ctx, params.id, params.goalTypeId, body.data.realizado))
    },
    { permission: "campaigns.edit" },
)
