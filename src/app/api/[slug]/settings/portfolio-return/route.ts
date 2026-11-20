import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { returnSettingsSchema } from "@/features/portfolios/schemas"
import { getReturnSettings, saveReturnSettings } from "@/features/portfolios/services/settings-service"

/** GET/PUT /api/{slug}/settings/portfolio-return — Configurações › Carteira › Devolução ao Bolsão (issue #88). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getReturnSettings(ctx.companyId)), { permission: "settings.portfolio.view" })

export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, returnSettingsSchema)
        if (!body.ok) return body.response
        return ok(await saveReturnSettings(ctx, body.data))
    },
    { permission: "settings.portfolio.return" },
)
