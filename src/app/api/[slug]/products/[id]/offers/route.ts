import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { productOfferCreateSchema } from "@/features/offers/schemas"
import { createOfferForProduct, listProductOffers } from "@/features/offers/services/product-offers-service"

type Params = { id: string }

/** GET /api/{slug}/products/{id}/offers — ofertas com este produto (só o item dele em cada uma). */
export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await listProductOffers(ctx, params.id)), { permission: "offers.view" })

/** POST /api/{slug}/products/{id}/offers — nova oferta já com este produto e o desconto dele. */
export const POST = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, productOfferCreateSchema)
        if (!body.ok) return body.response
        return created(await createOfferForProduct(ctx, params.id, body.data))
    },
    { permission: "offers.edit" },
)
