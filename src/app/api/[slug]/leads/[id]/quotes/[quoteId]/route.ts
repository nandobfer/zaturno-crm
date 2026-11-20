import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { quoteUpdateSchema } from "@/features/funnel/schemas"
import { updateQuote } from "@/features/funnel/services/quote-service"

/** PATCH /api/{slug}/leads/{id}/quotes/{quoteId} — itens (preço congelado) ou cancelamento. */
export const PATCH = withCompanyRoute<{ id: string; quoteId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, quoteUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateQuote(ctx, params.id, params.quoteId, body.data))
    },
    { permission: "quotes.edit" },
)
