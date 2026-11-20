import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { requestMoreSchema } from "@/features/portfolios/schemas"
import { requestMoreClients } from "@/features/portfolios/services/request-service"

/** POST /api/{slug}/portfolio-requests/more — "Pedir mais clientes" ao gerente (issue #88). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, requestMoreSchema)
        if (!body.ok) return body.response
        return created(await requestMoreClients(ctx, body.data))
    },
    { permission: "clients.portfolio.request_more" },
)
