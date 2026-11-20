import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { quoteSendPdfUrl } from "@/features/funnel/services/quote-send-service"

/** GET /api/{slug}/leads/{id}/quotes/{quoteId}/sends/{sendId}/pdf?download=1 — URL assinada do PDF como foi enviado. */
export const GET = withCompanyRoute<{ id: string; quoteId: string; sendId: string }>(
    async ({ req, ctx, params }) => ok({ url: await quoteSendPdfUrl(ctx, params.id, params.quoteId, params.sendId, req.nextUrl.searchParams.get("download") === "1") }),
    { permission: "quotes.view" },
)
