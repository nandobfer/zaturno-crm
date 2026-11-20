import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { quoteCatalogQuerySchema } from "@/features/funnel/schemas"
import { listQuoteCatalog } from "@/features/funnel/services/quote-service"

/**
 * GET /api/{slug}/leads/{id}/quotes/catalog?busca&oferta=todos|com|sem — produtos ativos para a
 * cotação, com o preço com que entram agora (melhor oferta cotável da filial do cliente ou tabela).
 */
export const GET = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const parsed = quoteCatalogQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listQuoteCatalog(ctx, params.id, parsed.data))
    },
    { permission: "quotes.edit" },
)
