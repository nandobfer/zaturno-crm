import { attachmentDisposition, inlineDisposition } from "@/lib/api/content-disposition"
import { AuthorizationError } from "@/lib/auth/errors"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { currentQuotePdf } from "@/features/funnel/services/quote-send-service"

/**
 * GET /api/{slug}/leads/{id}/quotes/{quoteId}/pdf — documento atual, sem registrar envio.
 * "Baixar PDF" (`quotes.send`); `?inline=1` só visualiza no navegador (modal do histórico do
 * cliente) e basta `quotes.view`.
 */
export const GET = withCompanyRoute<{ id: string; quoteId: string }>(
    async ({ req, ctx, params }) => {
        const inline = req.nextUrl.searchParams.get("inline") === "1"
        if (!inline && !ctx.can("quotes.send")) throw new AuthorizationError(403)
        const pdf = await currentQuotePdf(ctx, params.id, params.quoteId)
        return new Response(new Uint8Array(pdf.buffer), {
            headers: { "Content-Type": "application/pdf", "Content-Disposition": inline ? inlineDisposition(pdf.fileName) : attachmentDisposition(pdf.fileName), "Cache-Control": "no-store" },
        })
    },
    { permission: "quotes.view" },
)
