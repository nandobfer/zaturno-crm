import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { goalTypeInputSchema } from "@/features/goal-types/schemas"
import { createGoalType, listGoalTypes } from "@/features/goal-types/services/goal-type-service"

export const runtime = "nodejs"

/** GET /api/{slug}/settings/goal-types — tipos de meta da empresa (Configurações › Metas e etapa Segmento da campanha). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listGoalTypes(ctx)), { anyPermission: ["settings.goals.view", "campaigns.edit", "campaigns.view"] })

/** POST /api/{slug}/settings/goal-types — novo tipo de meta (nome + tipo do valor). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, goalTypeInputSchema)
        if (!body.ok) return body.response
        return created(await createGoalType(ctx, body.data))
    },
    { permission: "settings.goals.edit" },
)
