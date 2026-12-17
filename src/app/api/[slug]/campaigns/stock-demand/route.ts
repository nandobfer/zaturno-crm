import { ok } from "@/lib/api/responses"
import { AuthorizationError } from "@/lib/auth/errors"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { audiencePreviewSchema } from "@/features/campaigns/schemas"
import { campaignStockDemand } from "@/features/campaigns/services/stock-demand-service"
import { withValidClientFields } from "@/features/campaigns/services/segment-client-fields"

export const runtime = "nodejs"

/**
 * POST /api/{slug}/campaigns/stock-demand — Demanda prevista por produto da campanha (Cobertura do
 * estoque, issue #125): total comprado em 12 meses pelo segmento, nas filiais do segmento (com o escopo).
 * Exige `campaigns.view` e `stock.view` (issue #153): a Cobertura só aparece para quem vê estoque, e os
 * totais de compra não saem para quem não vê.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        if (!ctx.can("stock.view")) throw new AuthorizationError(403)
        const body = await parseBody(req, audiencePreviewSchema)
        if (!body.ok) return body.response
        return ok(await campaignStockDemand(ctx, await withValidClientFields(ctx.companyId, body.data)))
    },
    { permission: "campaigns.view" },
)
