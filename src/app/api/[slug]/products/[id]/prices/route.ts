import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { productPriceInputSchema, productPriceRemoveSchema } from "@/features/products/schemas"
import { removeProductPrice, setProductPrice } from "@/features/products/services/product-price-service"

export const runtime = "nodejs"

type Params = { id: string }

/** PUT /api/{slug}/products/{id}/prices — grava o preço de uma UF a partir de um dia (`{ uf, vigenteDesde, valores }`). */
export const PUT = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, productPriceInputSchema)
        if (!body.ok) return body.response
        return ok(await setProductPrice(ctx, params.id, body.data))
    },
    { permission: "products.edit" },
)

/** DELETE /api/{slug}/products/{id}/prices?uf=PR[&vigenteDesde=2026-11-01] — cancela um agendamento ou tira a UF. */
export const DELETE = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const parsed = productPriceRemoveSchema.safeParse(queryToObject(req.nextUrl.searchParams))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await removeProductPrice(ctx, params.id, parsed.data))
    },
    { permission: "products.edit" },
)
