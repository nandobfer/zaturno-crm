import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { alertSettingsInputSchema } from "@/features/alerts/schemas"
import { getAlertSettings, saveAlertSettings } from "@/features/alerts/services/alert-settings-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/alerts — tipos com ligado, prazo, limites e avisos (Configurações › Alertas). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getAlertSettings(ctx.companyId)), { permission: "settings.alerts.view" })

/** PUT /api/{slug}/settings/alerts — grava a configuração (auditada) e reavalia os alertas da empresa. */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, alertSettingsInputSchema)
        if (!body.ok) return body.response
        return ok(await saveAlertSettings(ctx, body.data))
    },
    { permission: "settings.alerts.edit" },
)
