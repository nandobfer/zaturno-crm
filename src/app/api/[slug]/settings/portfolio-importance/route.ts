import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importanceSettingsSchema } from "@/features/client-importance/schemas"
import { getImportanceSettingsDto, saveImportanceSettings } from "@/features/client-importance/services/importance-settings-service"

/** GET/PUT /api/{slug}/settings/portfolio-importance — Configurações › Carteira › Importância (issue #87). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getImportanceSettingsDto(ctx.companyId)), { permission: "settings.portfolio.view" })

export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importanceSettingsSchema)
        if (!body.ok) return body.response
        return ok(await saveImportanceSettings(ctx, body.data))
    },
    { permission: "settings.portfolio.importance" },
)
