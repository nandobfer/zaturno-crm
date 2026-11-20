import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { quoteCreateSchema } from "@/features/funnel/schemas"
import { createQuote, listQuotes } from "@/features/funnel/services/quote-service"

type Params = { id: string }

export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await listQuotes(ctx, params.id)), { permission: "quotes.view" })

/** POST — qualquer produto ativo (oferta cotável ou tabela); preço congelado; a primeira move para Venda quente. */
export const POST = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, quoteCreateSchema)
        if (!body.ok) return body.response
        return created(await createQuote(ctx, params.id, body.data))
    },
    { permission: "quotes.edit" },
)
