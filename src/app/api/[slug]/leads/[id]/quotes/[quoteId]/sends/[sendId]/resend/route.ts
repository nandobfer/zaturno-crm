import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { resendQuote } from "@/features/funnel/services/quote-send-service"
import { quoteSendSchema } from "@/features/proposals/schemas"

const resendSchema = quoteSendSchema.pick({ legenda: true, template: true })

/** POST /api/{slug}/leads/{id}/quotes/{quoteId}/sends/{sendId}/resend — "Reenviar": o mesmo PDF num novo envio (MSG-051). */
export const POST = withCompanyRoute<{ id: string; quoteId: string; sendId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, resendSchema)
        if (!body.ok) return body.response
        return created(await resendQuote(ctx, params.id, params.quoteId, params.sendId, body.data))
    },
    { permission: "quotes.send" },
)
