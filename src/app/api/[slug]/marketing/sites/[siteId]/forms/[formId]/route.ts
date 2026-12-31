import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { formUpdateSchema } from "@/features/marketing/sites/schemas"
import { updateForm } from "@/features/marketing/sites/services/form-service"

/** PATCH /api/{slug}/marketing/sites/{siteId}/forms/{formId} — edita, ativa ou pausa (ZC-94). Devolve o site. */
export const PATCH = withCompanyRoute<{ siteId: string; formId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, formUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateForm(ctx, params.siteId, params.formId, body.data))
    },
    { permission: "marketing.configure" },
)
