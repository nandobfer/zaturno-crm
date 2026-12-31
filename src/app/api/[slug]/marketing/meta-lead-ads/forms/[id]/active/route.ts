import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { metaFormActiveSchema } from "@/features/marketing/meta-lead-ads/schemas"
import { setFormActive } from "@/features/marketing/meta-lead-ads/services/form-service"

/** PUT — ativa ou pausa o recebimento. */
export const PUT = withCompanyRoute<{ slug: string; id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, metaFormActiveSchema)
        if (!body.ok) return body.response
        return ok(await setFormActive(ctx, params.id, body.data))
    },
    { permission: "marketing.configure" },
)
