import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listMarketingCampaigns } from "@/features/marketing/services/journey-query"

/** GET /api/{slug}/marketing/campaigns — campanhas publicitárias dos leads que a pessoa alcança (filtro do funil). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listMarketingCampaigns(ctx)), { permission: "marketing.view" })
