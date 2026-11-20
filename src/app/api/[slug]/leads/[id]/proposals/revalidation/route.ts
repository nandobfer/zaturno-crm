import { ok, validationError } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { z } from "zod"
import { proposalRevalidation } from "@/features/proposals/services/proposal-service"

const querySchema = z.object({ quoteId: z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido") })

/**
 * GET /api/{slug}/leads/{id}/proposals/revalidation?quoteId= — antes e depois dos preços da nova
 * versão quando a versão atual da cotação está vencida (RN-019, TEL-008).
 */
export const GET = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const parsed = querySchema.safeParse({ quoteId: req.nextUrl.searchParams.get("quoteId") })
        if (!parsed.success) return validationError(parsed.error)
        return ok(await proposalRevalidation(ctx, params.id, parsed.data.quoteId))
    },
    { permission: "proposals.create" },
)
