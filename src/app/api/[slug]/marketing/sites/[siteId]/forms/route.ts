import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { formCreateSchema } from "@/features/marketing/sites/schemas"
import { createForm } from "@/features/marketing/sites/services/form-service"

/** POST /api/{slug}/marketing/sites/{siteId}/forms — cadastra o formulário, pausado (ZC-94). Devolve o site. */
export const POST = withCompanyRoute<{ siteId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, formCreateSchema)
        if (!body.ok) return body.response
        return created(await createForm(ctx, params.siteId, body.data))
    },
    { permission: "marketing.configure" },
)
