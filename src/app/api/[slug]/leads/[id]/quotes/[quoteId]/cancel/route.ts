import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { cancelQuote } from "@/features/funnel/services/quote-service"

/** POST /api/{slug}/leads/{id}/quotes/{quoteId}/cancel — cancela a cotação aberta e as propostas ligadas (RN-012). */
export const POST = withCompanyRoute<{ id: string; quoteId: string }>(async ({ ctx, params }) => ok(await cancelQuote(ctx, params.id, params.quoteId)), {
    permission: "quotes.edit",
})
