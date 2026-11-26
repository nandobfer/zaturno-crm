import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { toggleSchema } from "@/features/classificador/schemas"
import { toggleClassificador } from "@/features/classificador/services/settings-service"

/** POST /api/{slug}/settings/classificador/toggle — liga (pré-requisitos) ou desliga o Classificador. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, toggleSchema)
        if (!body.ok) return body.response
        return ok(await toggleClassificador(ctx, body.data))
    },
    { permission: "classificador.configure" },
)
