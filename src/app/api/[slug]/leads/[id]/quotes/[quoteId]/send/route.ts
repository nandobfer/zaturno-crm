import { created } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { sendQuote } from "@/features/funnel/services/quote-send-service"
import { quoteSendSchema } from "@/features/proposals/schemas"

/**
 * POST /api/{slug}/leads/{id}/quotes/{quoteId}/send — envio direto da cotação (RN-045 a RN-051):
 * novo PDF com os valores atuais, pela conversa do contato. Prazo opcional limitado ao fim das
 * ofertas; oferta encerrada bloqueia (422 com as saídas). Não muda o funil.
 */
export const POST = withCompanyRoute<{ id: string; quoteId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, quoteSendSchema)
        if (!body.ok) return body.response
        return created(await sendQuote(ctx, params.id, params.quoteId, body.data))
    },
    { permission: "quotes.send" },
)
