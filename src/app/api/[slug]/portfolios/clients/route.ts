import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { portfoliosClientsQuerySchema } from "@/features/portfolios/schemas"
import { listPortfoliosClients } from "@/features/portfolios/services/portfolio-clients-service"

/**
 * GET /api/{slug}/portfolios/clients — lista da tela Carteiras (issue #88): os clientes das filiais de
 * quem gere, com filtros de vendedor ("sem" = sem vendedor), filial, cidade, situação de compra e alerta.
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = portfoliosClientsQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["vendedor", "filial", "cidade", "compras", "alerta", "produtos"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listPortfoliosClients(ctx, parsed.data))
    },
    { permission: "portfolios.view" },
)
