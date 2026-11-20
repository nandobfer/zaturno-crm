import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { settingsPatchSchema } from "@/features/garimpeiro/schemas"
import { getGarimpeiroSettings, saveGarimpeiroSettings } from "@/features/garimpeiro/services/settings-service"

/** GET /api/{slug}/settings/garimpeiro — configuração do Agente Garimpeiro (todas as filiais). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getGarimpeiroSettings(ctx)), { permission: "garimpeiro.configure" })

/** PATCH — grava as seções enviadas (auditadas); com o Garimpeiro ligado, reclassifica a base. */
export const PATCH = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, settingsPatchSchema)
        if (!body.ok) return body.response
        return ok(await saveGarimpeiroSettings(ctx, body.data))
    },
    { permission: "garimpeiro.configure" },
)
