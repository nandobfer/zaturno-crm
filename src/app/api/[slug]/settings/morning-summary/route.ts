import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { morningSummarySettingsSchema } from "@/features/my-day/schemas"
import { getMorningSummarySettings, saveMorningSummarySettings } from "@/features/my-day/services/morning-summary-settings-service"

/** GET/PUT /api/{slug}/settings/morning-summary — Configurações › Carteira › Resumo matinal (issue #90). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getMorningSummarySettings(ctx.companyId)), { permission: "settings.portfolio.view" })

export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, morningSummarySettingsSchema)
        if (!body.ok) return body.response
        return ok(await saveMorningSummarySettings(ctx, body.data))
    },
    { permission: "settings.portfolio.morning_summary" },
)
