import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { rejectRequestSchema } from "@/features/portfolios/schemas"
import { rejectRequest } from "@/features/portfolios/services/request-service"

/** POST /api/{slug}/portfolio-requests/{id}/reject — recusa um pedido com motivo (issue #88). */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, rejectRequestSchema)
        if (!body.ok) return body.response
        return ok(await rejectRequest(ctx, params.id, body.data))
    },
    { permission: "portfolios.requests.decide" },
)
