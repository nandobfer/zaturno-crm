import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { toggleSchema } from "@/features/garimpeiro/schemas"
import { toggleGarimpeiro } from "@/features/garimpeiro/services/settings-service"

/** POST /api/{slug}/settings/garimpeiro/toggle — liga (pré-requisitos) ou desliga o Garimpeiro. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, toggleSchema)
        if (!body.ok) return body.response
        return ok(await toggleGarimpeiro(ctx, body.data))
    },
    { permission: "garimpeiro.configure" },
)
