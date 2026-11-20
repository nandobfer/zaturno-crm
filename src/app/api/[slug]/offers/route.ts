import { created, ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { offerInputSchema, offerListQuerySchema } from "@/features/offers/schemas"
import { createOffer, listOffers } from "@/features/offers/services/offer-service"

/** GET /api/{slug}/offers — ofertas no escopo de filial, com produtos e preço final. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = offerListQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["situacao"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listOffers(ctx, parsed.data))
    },
    { permission: "offers.view" },
)

/** POST /api/{slug}/offers — nova oferta (código `OF-0001` gerado). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, offerInputSchema)
        if (!body.ok) return body.response
        return created(await createOffer(ctx, body.data))
    },
    { permission: "offers.edit" },
)
