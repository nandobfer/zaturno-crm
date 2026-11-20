import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { quotableQuerySchema } from "@/features/offers/schemas"
import { quotableOffers } from "@/features/offers/services/offer-service"

/** GET /api/{slug}/offers/quotable?clientId&filialId — ofertas ativas, vigentes e da filial da venda (padrão: a do cliente), com o preço na UF dela. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = quotableQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await quotableOffers(ctx, parsed.data.clientId, parsed.data.filialId, parsed.data.quoteId))
    },
    { permission: "quotes.edit" },
)
