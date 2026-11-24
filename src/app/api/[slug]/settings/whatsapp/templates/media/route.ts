import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { mediaRegisterSchema } from "@/features/settings/schemas/whatsapp-template.schema"
import { registerTemplateMedia } from "@/features/whatsapp/templates/template-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 120

/** POST /api/{slug}/settings/whatsapp/templates/media — envia à Meta o exemplo já no storage e devolve o `mediaHandle`. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, mediaRegisterSchema)
        if (!body.ok) return body.response
        return ok(await registerTemplateMedia(ctx, body.data, req.nextUrl.searchParams.get("numero")))
    },
    { permission: "settings.whatsapp.templates" },
)
