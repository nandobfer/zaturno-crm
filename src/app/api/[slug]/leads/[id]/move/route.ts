import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { moveLeadSchema } from "@/features/funnel/schemas"
import { moveLead } from "@/features/funnel/services/lead-service"

/** PATCH /api/{slug}/leads/{id}/move — valida a transição, reposiciona e registra o histórico. */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, moveLeadSchema)
        if (!body.ok) return body.response
        return ok(await moveLead(ctx, params.id, body.data))
    },
    { anyPermission: ["funnel.move", "funnel.mark_lost", "funnel.reopen"] },
)
