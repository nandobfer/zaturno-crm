import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { productOptionsQuerySchema } from "@/features/products/schemas"
import { listProductOptions } from "@/features/products/services/product-service"

/** GET /api/{slug}/products/options?busca|ids — busca leve de produtos (nome e SKU): ofertas e o filtro "Comprou o produto" da tela Carteiras. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = productOptionsQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["ids"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listProductOptions(ctx, parsed.data))
    },
    { anyPermission: ["products.view", "offers.view", "portfolios.view"] },
)
