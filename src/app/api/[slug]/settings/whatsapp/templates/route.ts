import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { templateFormSchema } from "@/features/settings/schemas/whatsapp-template.schema"
import { createCompanyTemplate, listCompanyTemplates } from "@/features/whatsapp/templates/template-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/whatsapp/templates[?refresh=true][&numero=] — templates da WABA do número (sem `numero`, o único ativo) (refresh exige `.templates`). */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => ok(await listCompanyTemplates(ctx, req.nextUrl.searchParams.get("refresh") === "true", req.nextUrl.searchParams.get("numero"))),
    { permission: "settings.whatsapp.view" },
)

/** POST /api/{slug}/settings/whatsapp/templates — cria e envia à Meta para aprovação. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, templateFormSchema)
        if (!body.ok) return body.response
        return ok(await createCompanyTemplate(ctx, body.data, req.nextUrl.searchParams.get("numero")), { status: 201 })
    },
    { permission: "settings.whatsapp.templates" },
)
