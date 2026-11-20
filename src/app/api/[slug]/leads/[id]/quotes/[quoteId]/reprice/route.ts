import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { quoteRepricePreview, repriceQuote } from "@/features/funnel/services/quote-reprice-service"

type Params = { id: string; quoteId: string }

/** GET /api/{slug}/leads/{id}/quotes/{quoteId}/reprice — antes e depois dos itens com oferta encerrada. */
export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await quoteRepricePreview(ctx, params.id, params.quoteId)), { permission: "quotes.edit" })

/** POST — aplica os preços vigentes aos itens com oferta encerrada (a cotação fica alterada). */
export const POST = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await repriceQuote(ctx, params.id, params.quoteId)), { permission: "quotes.edit" })
