import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assignLeadSchema } from "@/features/funnel/schemas"
import { assignLead } from "@/features/funnel/services/lead-service"

/** PATCH /api/{slug}/leads/{id}/assign — define (ou remove) o responsável. */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, assignLeadSchema)
        if (!body.ok) return body.response
        return ok(await assignLead(ctx, params.id, body.data.responsavelId))
    },
    { permission: "funnel.assign" },
)
