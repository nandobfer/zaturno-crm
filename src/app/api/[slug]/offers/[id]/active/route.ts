import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { offerActiveSchema } from "@/features/offers/schemas"
import { setOfferActive } from "@/features/offers/services/offer-service"

type Params = { id: string }

/** PATCH /api/{slug}/offers/{id}/active — interruptor ativa/inativa (desativar sempre é possível). */
export const PATCH = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, offerActiveSchema)
        if (!body.ok) return body.response
        return ok(await setOfferActive(ctx, params.id, body.data.ativa))
    },
    { permission: "offers.edit" },
)
