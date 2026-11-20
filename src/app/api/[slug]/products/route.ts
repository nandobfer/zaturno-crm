import { created, ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { productInputSchema, productListQuerySchema } from "@/features/products/schemas"
import { createProduct, listProducts } from "@/features/products/services/product-service"

/** GET /api/{slug}/products — catálogo da empresa com o resumo das ofertas de cada produto. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = productListQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["categoria", "situacao", "campos", "estoque", "estoqueFiliais", "ids"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listProducts(ctx, parsed.data))
    },
    { permission: "products.view" },
)

/** POST /api/{slug}/products — novo produto (SKU único na empresa). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, productInputSchema)
        if (!body.ok) return body.response
        return created(await createProduct(ctx, body.data))
    },
    { permission: "products.edit" },
)
