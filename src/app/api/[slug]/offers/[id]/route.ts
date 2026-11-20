import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { offerInputSchema } from "@/features/offers/schemas"
import { getOffer, removeOffer, updateOffer } from "@/features/offers/services/offer-service"

type Params = { id: string }

/** GET /api/{slug}/offers/{id} — com produtos, preço final e campanhas vinculadas. */
export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await getOffer(ctx, params.id)), { permission: "offers.view" })

/** PUT — cabeçalho e itens (409 OFFER_LOCKED se divulgada por campanha; 409 OFFER_OVERLAP). */
export const PUT = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, offerInputSchema)
        if (!body.ok) return body.response
        return ok(await updateOffer(ctx, params.id, body.data))
    },
    { permission: "offers.edit" },
)

/** DELETE — só sem campanha vinculada (senão 409 OFFER_IN_USE: desative). */
export const DELETE = withCompanyRoute<Params>(
    async ({ ctx, params }) => {
        await removeOffer(ctx, params.id)
        return ok({ removida: true })
    },
    { permission: "offers.edit" },
)
