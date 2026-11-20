import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { visitSettingsSchema } from "@/features/visits/schemas"
import { getVisitSettings, saveVisitSettings } from "@/features/visits/services/visit-settings-service"

/** GET/PUT /api/{slug}/settings/visits — Configurações › Carteira › Visitas (issue #51). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getVisitSettings(ctx.companyId)), { permission: "settings.portfolio.view" })

export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, visitSettingsSchema)
        if (!body.ok) return body.response
        return ok(await saveVisitSettings(ctx, body.data))
    },
    { permission: "settings.portfolio.visits" },
)
