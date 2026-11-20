import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { headerMediaUploadSchema } from "@/features/campaigns/schemas"
import { createHeaderMediaUploadUrl } from "@/features/campaigns/services/campaign-template-service"

/** POST /api/{slug}/campaigns/header-media/upload-url — URL de PUT do arquivo do cabeçalho do template. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, headerMediaUploadSchema)
        if (!body.ok) return body.response
        return ok(await createHeaderMediaUploadUrl(ctx, body.data))
    },
    { permission: "campaigns.edit" },
)
