import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { runCampaignAction } from "@/features/campaigns/services/campaign-service"

/** POST /api/{slug}/campaigns/{id}/complete — ação de disparo validada no servidor (o motor obedece ao status gravado). */
export const POST = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await runCampaignAction(ctx, params.id, "complete")), {
    permission: "campaigns.dispatch",
})
