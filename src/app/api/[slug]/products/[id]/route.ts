import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { productInputSchema } from "@/features/products/schemas"
import { getProduct, removeProduct, updateProduct } from "@/features/products/services/product-service"

type Params = { id: string }

/** GET /api/{slug}/products/{id} */
export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await getProduct(ctx, params.id)), { permission: "products.view" })

/** PUT /api/{slug}/products/{id} — dados gerais (o preço novo vale para os descontos das ofertas). */
export const PUT = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, productInputSchema)
        if (!body.ok) return body.response
        return ok(await updateProduct(ctx, params.id, body.data))
    },
    { permission: "products.edit" },
)

/** DELETE — só sem oferta usando o produto (senão 409 PRODUCT_IN_USE: desative). */
export const DELETE = withCompanyRoute<Params>(
    async ({ ctx, params }) => {
        await removeProduct(ctx, params.id)
        return ok({ removido: true })
    },
    { permission: "products.edit" },
)
