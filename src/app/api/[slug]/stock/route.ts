import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { stockListQuerySchema } from "@/features/stock/schemas"
import { listStockMatrix } from "@/features/stock/services/stock-service"

/** GET /api/{slug}/stock — tela Estoque: uma linha por produto e as filiais lado a lado. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = stockListQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["filial", "categoria", "situacao"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listStockMatrix(ctx, parsed.data))
    },
    { permission: "stock.view" },
)
