import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { fulfillRequestSchema } from "@/features/portfolios/schemas"
import { fulfillRequest } from "@/features/portfolios/services/request-service"

/** POST /api/{slug}/portfolio-requests/{id}/fulfill — atende "Pedir mais clientes" com clientes do Bolsão (um bloco), issue #88. */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, fulfillRequestSchema)
        if (!body.ok) return body.response
        return ok(await fulfillRequest(ctx, params.id, body.data.clientIds))
    },
    { permission: "portfolios.requests.decide" },
)
