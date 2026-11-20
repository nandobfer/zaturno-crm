import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { myCampaignGoals } from "@/features/dashboard/services/my-campaign-goals"

/** GET /api/{slug}/dashboard/my-campaign-goals — metas das campanhas em andamento com clientes da minha carteira. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await myCampaignGoals(ctx)), { permission: "dashboard.view" })
