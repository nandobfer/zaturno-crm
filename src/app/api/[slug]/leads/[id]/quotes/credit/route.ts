import { z } from "zod"
import { ok, validationError } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { quoteCredit } from "@/features/funnel/services/quote-credit"

const querySchema = z.object({ total: z.coerce.number().min(0).max(1_000_000_000_000).optional() })

/**
 * GET /api/{slug}/leads/{id}/quotes/credit?total= — alerta de limite de crédito por cotação aberta
 * e, com `total`, a avaliação do total em edição (RN-013; nunca bloqueia).
 */
export const GET = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const parsed = querySchema.safeParse({ total: req.nextUrl.searchParams.get("total") ?? undefined })
        if (!parsed.success) return validationError(parsed.error)
        return ok(await quoteCredit(ctx, params.id, parsed.data.total))
    },
    { permission: "quotes.view" },
)
