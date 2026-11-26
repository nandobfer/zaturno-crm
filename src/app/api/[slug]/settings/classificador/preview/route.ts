import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { previewSchema } from "@/features/classificador/schemas"
import { previewClassification } from "@/features/classificador/services/preview-service"

/** POST /api/{slug}/settings/classificador/preview — prévia da configuração em edição (nada é gravado). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, previewSchema)
        if (!body.ok) return body.response
        return ok(await previewClassification(ctx, body.data))
    },
    { permission: "classificador.configure" },
)
