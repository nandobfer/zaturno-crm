import { ok, validationError } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { z } from "zod"
import { proposalPreviewContext } from "@/features/proposals/services/proposal-service"

const querySchema = z.object({ quoteId: z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido").nullable() })

/**
 * GET /api/{slug}/leads/{id}/proposals/context?quoteId= — valores das variáveis para a prévia (o
 * servidor recalcula ao emitir). `quoteId` (opcional): a filial é a da venda dessa cotação.
 */
export const GET = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const parsed = querySchema.safeParse({ quoteId: req.nextUrl.searchParams.get("quoteId") || null })
        if (!parsed.success) return validationError(parsed.error)
        return ok(await proposalPreviewContext(ctx, params.id, parsed.data.quoteId))
    },
    { permission: "proposals.create" },
)
