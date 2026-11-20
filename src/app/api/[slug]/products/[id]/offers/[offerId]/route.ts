import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { productOfferDiscountSchema } from "@/features/offers/schemas"
import { addProductToOffer, removeProductFromOffer, updateProductDiscount } from "@/features/offers/services/product-offers-service"

type Params = { id: string; offerId: string }

/** POST /api/{slug}/products/{id}/offers/{offerId} — inclui o produto numa oferta existente. */
export const POST = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, productOfferDiscountSchema)
        if (!body.ok) return body.response
        await addProductToOffer(ctx, params.id, params.offerId, body.data.linhas)
        return ok({ incluido: true })
    },
    { permission: "offers.edit" },
)

/** PUT /api/{slug}/products/{id}/offers/{offerId} — muda só as linhas de preço deste produto na oferta. */
export const PUT = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, productOfferDiscountSchema)
        if (!body.ok) return body.response
        await updateProductDiscount(ctx, params.id, params.offerId, body.data.linhas)
        return ok({ atualizado: true })
    },
    { permission: "offers.edit" },
)

/** DELETE — tira o produto da oferta (os demais produtos continuam). */
export const DELETE = withCompanyRoute<Params>(
    async ({ ctx, params }) => {
        await removeProductFromOffer(ctx, params.id, params.offerId)
        return ok({ removido: true })
    },
    { permission: "offers.edit" },
)
