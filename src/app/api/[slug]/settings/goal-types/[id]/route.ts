import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { goalTypeUpdateSchema } from "@/features/goal-types/schemas"
import { updateGoalType } from "@/features/goal-types/services/goal-type-service"

export const runtime = "nodejs"

/** PATCH /api/{slug}/settings/goal-types/{id} — renomeia, troca o tipo do valor (só personalizadas) ou ativa/desativa. */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, goalTypeUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateGoalType(ctx, params.id, body.data))
    },
    { permission: "settings.goals.edit" },
)
