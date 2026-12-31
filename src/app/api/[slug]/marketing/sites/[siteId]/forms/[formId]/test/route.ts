import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { formTestSchema } from "@/features/marketing/sites/schemas"
import { testForm } from "@/features/marketing/sites/services/form-service"

/** POST /api/{slug}/marketing/sites/{siteId}/forms/{formId}/test — teste local, sem gravar nada (ZC-94). */
export const POST = withCompanyRoute<{ siteId: string; formId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, formTestSchema)
        if (!body.ok) return body.response
        return ok(await testForm(ctx, params.siteId, params.formId, body.data.campos))
    },
    { permission: "marketing.configure" },
)
