import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { garimpeiroSettingsPatchSchema } from "@/features/garimpeiro/schemas"
import { getGarimpeiroSettings, saveGarimpeiroSettings } from "@/features/garimpeiro/services/settings-service"

/** GET /api/{slug}/settings/garimpeiro — configuração do Agente Garimpeiro da empresa (ZC-50). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getGarimpeiroSettings(ctx)), { permission: "garimpeiro.view" })

/** PATCH — pontuação mínima, coluna de destino, responsável e ação de desqualificação (auditado). */
export const PATCH = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, garimpeiroSettingsPatchSchema)
        if (!body.ok) return body.response
        return ok(await saveGarimpeiroSettings(ctx, body.data))
    },
    { permission: "garimpeiro.configure" },
)
