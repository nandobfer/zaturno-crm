import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { mediaUploadUrlSchema } from "@/features/settings/schemas/whatsapp-template.schema"
import { createTemplateMediaUploadUrl } from "@/features/whatsapp/templates/template-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/{slug}/settings/whatsapp/templates/media/upload-url — URL de PUT para o exemplo do cabeçalho. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, mediaUploadUrlSchema)
        if (!body.ok) return body.response
        return ok(await createTemplateMediaUploadUrl(ctx, body.data, req.nextUrl.searchParams.get("numero")))
    },
    { permission: "settings.whatsapp.templates" },
)
