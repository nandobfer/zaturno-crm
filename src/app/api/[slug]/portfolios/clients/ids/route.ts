import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { portfoliosClientsQuerySchema } from "@/features/portfolios/schemas"
import { listPortfoliosClientIds } from "@/features/portfolios/services/portfolio-clients-service"

/** GET /api/{slug}/portfolios/clients/ids — "Selecionar todos do filtro" da tela Carteiras (issue #88). */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = portfoliosClientsQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["vendedor", "filial", "cidade", "compras", "alerta", "produtos"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listPortfoliosClientIds(ctx, parsed.data))
    },
    { permission: "portfolios.view" },
)
