import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { getSignupSettings, signupSettingsSchema, updateSignupSettings } from "@/features/auth/services/signup-settings"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/auth/settings — perfil padrão dos novos usuários e as opções válidas. */
export const GET = withAuthRoute(async () => ok(await getSignupSettings()), { permission: "integrations.auth.view" })

/** PATCH /api/integrations/auth/settings — troca o perfil padrão (`null` fecha o cadastro). 409 em conflito de versão. */
export const PATCH = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, signupSettingsSchema)
        if (!body.ok) return body.response
        return ok(await updateSignupSettings(body.data, auth))
    },
    { permission: "integrations.auth.edit" },
)
