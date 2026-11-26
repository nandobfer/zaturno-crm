import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { settingsPatchSchema } from "@/features/classificador/schemas"
import { getClassificadorSettings, saveClassificadorSettings } from "@/features/classificador/services/settings-service"

/** GET /api/{slug}/settings/classificador — configuração do Agente Classificador (todas as filiais). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getClassificadorSettings(ctx)), { permission: "classificador.configure" })

/** PATCH — grava as seções enviadas (auditadas); com o Classificador ligado, reclassifica a base. */
export const PATCH = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, settingsPatchSchema)
        if (!body.ok) return body.response
        return ok(await saveClassificadorSettings(ctx, body.data))
    },
    { permission: "classificador.configure" },
)
