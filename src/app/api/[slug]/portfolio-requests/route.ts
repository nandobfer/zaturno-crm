import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { requestClientSchema } from "@/features/portfolios/schemas"
import { listMyRequests, requestClient } from "@/features/portfolios/services/request-service"

/**
 * GET /api/{slug}/portfolio-requests — "Meus pedidos" de quem está logado.
 * POST — "Pedir para minha carteira" um cliente (`clients.portfolio.request` + "Ver o Bolsão"), issue #88.
 */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listMyRequests(ctx)), { anyPermission: ["clients.portfolio.request", "clients.portfolio.request_more"] })

export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, requestClientSchema)
        if (!body.ok) return body.response
        return created(await requestClient(ctx, body.data))
    },
    { permission: "clients.portfolio.request" },
)
