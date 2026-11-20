import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { runCampaignAction } from "@/features/campaigns/services/campaign-service"

/** POST /api/{slug}/campaigns/{id}/submit — transição validada no servidor (FR-048). */
export const POST = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await runCampaignAction(ctx, params.id, "submit")), {
    permission: "campaigns.submit",
})
