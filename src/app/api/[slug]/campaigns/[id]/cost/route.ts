import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getCampaignCost } from "@/features/campaigns/services/campaign-cost-service"

/**
 * GET /api/{slug}/campaigns/{id}/cost — custo real (Meta), rateado pelo volume do número de envio. Permissão de custos +
 * o escopo de `campaigns.view` da campanha (fora dele, 404); falha da Meta → 502 `COST_REPORT_UNAVAILABLE`.
 */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getCampaignCost(ctx, params.id)), {
    permission: "dashboard.campaigns.costs",
})
