import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { salesPreferencesSchema } from "@/features/sales-settings/schemas"
import { getSalesSettings, updateSalesSettings } from "@/features/sales-settings/services/sales-settings-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/sales-preferences — padrão da empresa para o histórico do cliente. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getSalesSettings(ctx)), { permission: "settings.sales.view" })

/** PUT /api/{slug}/settings/sales-preferences — altera o padrão (auditado; tempo real para a empresa). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, salesPreferencesSchema)
        if (!body.ok) return body.response
        return ok(await updateSalesSettings(ctx, body.data))
    },
    { permission: "settings.sales.preferences.edit" },
)
