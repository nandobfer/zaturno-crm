import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { dashboardSettingsSchema } from "@/features/dashboard-settings/schemas"
import { getDashboardSettings, updateDashboardSettings } from "@/features/dashboard-settings/services/dashboard-settings-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/dashboards — indicadores de volume, prazo de "não entregue" e categorias disponíveis. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getDashboardSettings(ctx)), { permission: "settings.dashboards.view" })

/** PUT /api/{slug}/settings/dashboards — grava a configuração inteira (auditada). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, dashboardSettingsSchema)
        if (!body.ok) return body.response
        return ok(await updateDashboardSettings(ctx, body.data))
    },
    { permission: "settings.dashboards.edit" },
)
