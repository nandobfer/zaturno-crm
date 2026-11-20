import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { myDayPreferencesSchema } from "@/features/my-day/schemas"
import { getMyDayPreferences, saveMyDayPreferences } from "@/features/my-day/services/my-day-preferences-service"

/** GET/PUT /api/{slug}/my-day/preferences — celular e "Receber o resumo matinal" de quem está logado (issue #90). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getMyDayPreferences(ctx)), { permission: "my_day.view" })

export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, myDayPreferencesSchema)
        if (!body.ok) return body.response
        return ok(await saveMyDayPreferences(ctx, body.data))
    },
    { permission: "my_day.view" },
)
