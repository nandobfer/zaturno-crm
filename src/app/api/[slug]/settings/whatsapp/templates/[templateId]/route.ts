import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { templateFormSchema } from "@/features/settings/schemas/whatsapp-template.schema"
import { deleteCompanyTemplate, updateCompanyTemplate } from "@/features/whatsapp/templates/template-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Params = { templateId: string }

/** PUT /api/{slug}/settings/whatsapp/templates/{templateId} — edita (só a empresa dona, status aceito pela Meta). */
export const PUT = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, templateFormSchema)
        if (!body.ok) return body.response
        return ok(await updateCompanyTemplate(ctx, params.templateId, body.data, req.nextUrl.searchParams.get("numero")))
    },
    { permission: "settings.whatsapp.templates" },
)

/** DELETE /api/{slug}/settings/whatsapp/templates/{templateId} — exclui na Meta (só a empresa dona). */
export const DELETE = withCompanyRoute<Params>(async ({ req, ctx, params }) => ok(await deleteCompanyTemplate(ctx, params.templateId, req.nextUrl.searchParams.get("numero"))), { permission: "settings.whatsapp.templates" })
