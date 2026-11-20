import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { campaignGoals } from "@/features/campaigns/services/campaign-goals-service"

export const runtime = "nodejs"

/** GET /api/{slug}/campaigns/{id}/goals — metas da campanha com o realizado (meta × realizado). */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await campaignGoals(ctx, params.id)), { permission: "campaigns.view" })
