import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { stockLookupQuerySchema } from "@/features/stock/schemas"
import { lookupStock } from "@/features/stock/services/stock-service"

/** GET /api/{slug}/stock/lookup — produtos (pelos ids ou pela busca) em todas as filiais; `clienteId` põe a filial do cliente primeiro. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = stockLookupQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["productIds"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await lookupStock(ctx, parsed.data))
    },
    { permission: "stock.view" },
)
