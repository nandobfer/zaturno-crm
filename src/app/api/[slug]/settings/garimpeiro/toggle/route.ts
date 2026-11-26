import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { garimpeiroToggleSchema } from "@/features/garimpeiro/schemas"
import { toggleGarimpeiro } from "@/features/garimpeiro/services/settings-service"

/** POST /api/{slug}/settings/garimpeiro/toggle — liga (pré-requisitos, 422 com o que falta) ou desliga na empresa. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, garimpeiroToggleSchema)
        if (!body.ok) return body.response
        return ok(await toggleGarimpeiro(ctx, body.data))
    },
    { permission: "garimpeiro.configure" },
)
