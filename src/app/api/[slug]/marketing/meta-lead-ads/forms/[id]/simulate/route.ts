import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { metaFormSimulateSchema } from "@/features/marketing/meta-lead-ads/schemas"
import { simulateForm } from "@/features/marketing/meta-lead-ads/services/form-service"

/** POST — simula com respostas fictícias, sem gravar nem chamar a Meta. */
export const POST = withCompanyRoute<{ slug: string; id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, metaFormSimulateSchema)
        if (!body.ok) return body.response
        return ok(await simulateForm(ctx, params.id, body.data))
    },
    { permission: "marketing.configure" },
)
